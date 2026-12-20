import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type {
  HostedCheckoutRequest,
  HostedCheckoutResult,
  PaymentProviderAdapter,
  PaymentStatusResult,
  RefundRequest,
  RefundResult,
  WebhookParsedEvent,
} from './types';

function getRazorpayCredentials() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    throw new Error('Razorpay API credentials are not configured');
  }
  return {
    keyId,
    keySecret,
    authHeader: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
  };
}

/**
 * Razorpay hosted-checkout adapter.
 * Card/UPI details are entered exclusively on Razorpay's hosted checkout page and never touch app servers.
 */
export class RazorpayAdapter implements PaymentProviderAdapter {
  readonly name = 'razorpay' as const;

  async createHostedCheckout(input: HostedCheckoutRequest): Promise<HostedCheckoutResult> {
    const { authHeader } = getRazorpayCredentials();

    const response = await fetch('https://api.razorpay.com/v1/payment_links', {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
        'X-Razorpay-Idempotency': input.idempotencyKey,
      },
      body: JSON.stringify({
        amount: input.amountPaise,
        currency: input.currency,
        accept_partial: false,
        reference_id: input.orderId,
        description: input.description,
        customer: {
          name: input.customerName,
          email: input.customerEmail,
        },
        notify: { email: true, sms: false },
        reminder_enable: false,
        notes: {
          order_id: input.orderId,
          contract_id: input.contractId,
        },
        callback_url: input.callbackUrl,
        callback_method: 'get',
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Razorpay hosted link creation failed (${response.status}): ${errText.slice(0, 160)}`);
    }

    const data = (await response.json()) as { id: string; short_url: string };
    return {
      providerOrderId: data.id,
      checkoutUrl: data.short_url,
    };
  }

  verifyWebhookSignature(rawBody: string, signatureHeader: string | null, secretOverride?: string): boolean {
    const secret = secretOverride ?? process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret || !signatureHeader) return false;

    const expectedHex = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
    const providedHex = signatureHeader.trim();

    if (expectedHex.length !== providedHex.length) return false;

    try {
      return timingSafeEqual(Buffer.from(expectedHex, 'hex'), Buffer.from(providedHex, 'hex'));
    } catch {
      return false;
    }
  }

  parseWebhookEvent(rawBody: string, eventIdHeader?: string | null): WebhookParsedEvent {
    const payload = JSON.parse(rawBody) as {
      event?: string;
      payload?: {
        payment_link?: { entity?: { id?: string; reference_id?: string } };
        payment?: { entity?: { id?: string; order_id?: string; amount?: number; notes?: Record<string, string> } };
        refund?: { entity?: { id?: string; payment_id?: string; amount?: number } };
      };
    };

    const rawType = payload.event || 'unknown';
    const eventId = eventIdHeader?.trim() || createHash('sha256').update(rawBody).digest('hex');
    const plinkId = payload.payload?.payment_link?.entity?.id;
    const paymentEntity = payload.payload?.payment?.entity;
    const refundEntity = payload.payload?.refund?.entity;

    if (rawType === 'payment_link.paid') {
      return {
        eventId,
        eventType: 'payment_link.paid',
        providerOrderId: plinkId || paymentEntity?.order_id,
        providerPaymentId: paymentEntity?.id,
        amountPaise: paymentEntity?.amount,
        rawType,
      };
    }

    if (rawType === 'payment.captured') {
      return {
        eventId,
        eventType: 'payment.captured',
        providerOrderId: plinkId || paymentEntity?.order_id,
        providerPaymentId: paymentEntity?.id,
        amountPaise: paymentEntity?.amount,
        rawType,
      };
    }

    if (rawType === 'payment.failed') {
      return {
        eventId,
        eventType: 'payment.failed',
        providerOrderId: plinkId || paymentEntity?.order_id,
        providerPaymentId: paymentEntity?.id,
        rawType,
      };
    }

    if (rawType === 'refund.processed') {
      return {
        eventId,
        eventType: 'refund.processed',
        providerPaymentId: refundEntity?.payment_id,
        providerRefundId: refundEntity?.id,
        amountPaise: refundEntity?.amount,
        rawType,
      };
    }

    return { eventId, eventType: 'ignored', rawType };
  }

  async createRefund(input: RefundRequest): Promise<RefundResult> {
    const { authHeader } = getRazorpayCredentials();

    const response = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(input.providerPaymentId)}/refund`,
      {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
          'X-Razorpay-Idempotency': input.idempotencyKey,
        },
        body: JSON.stringify({
          amount: input.amountPaise,
          speed: 'normal',
          notes: { reason: input.reason.slice(0, 200) },
        }),
      },
    );

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Razorpay refund failed (${response.status}): ${errText.slice(0, 160)}`);
    }

    const data = (await response.json()) as { id: string; status: string };
    return { providerRefundId: data.id, status: data.status };
  }

  async fetchOrderOrPaymentStatus(
    providerOrderId: string,
    providerPaymentId?: string | null,
  ): Promise<PaymentStatusResult> {
    const { authHeader } = getRazorpayCredentials();

    if (providerPaymentId) {
      const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(providerPaymentId)}`, {
        headers: { Authorization: authHeader },
      });
      if (res.ok) {
        const data = (await res.json()) as { id: string; status: string; amount: number };
        if (data.status === 'captured') return { status: 'captured', providerPaymentId: data.id, amountPaise: data.amount };
        if (data.status === 'refunded') return { status: 'refunded', providerPaymentId: data.id, amountPaise: data.amount };
        if (data.status === 'failed') return { status: 'failed', providerPaymentId: data.id };
      }
    }

    const plinkRes = await fetch(`https://api.razorpay.com/v1/payment_links/${encodeURIComponent(providerOrderId)}`, {
      headers: { Authorization: authHeader },
    });
    if (!plinkRes.ok) {
      return { status: 'pending' };
    }
    const plink = (await plinkRes.json()) as {
      status: string;
      payments?: { payment_id?: string; status?: string }[];
    };
    const capturedPayment = plink.payments?.find((p) => p.status === 'captured');
    if (plink.status === 'paid' && capturedPayment?.payment_id) {
      return { status: 'captured', providerPaymentId: capturedPayment.payment_id };
    }
    if (plink.status === 'cancelled' || plink.status === 'expired') {
      return { status: 'failed' };
    }
    return { status: 'pending' };
  }
}
