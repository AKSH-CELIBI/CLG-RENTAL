export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { createPrivilegedServerClient } from '@/lib/supabase-server';
import { apiError, apiOk } from '@/lib/api-validators';
import { isPaymentsEnabled } from '@/lib/payments/feature-flag';
import { getPaymentAdapter } from '@/lib/payments/service';

export async function POST(req: NextRequest) {
  if (!isPaymentsEnabled()) {
    return apiError('Platform payments are disabled', 503, 'PAYMENTS_DISABLED');
  }

  const rawBody = await req.text();
  const signature = req.headers.get('x-razorpay-signature');
  const eventIdHeader = req.headers.get('x-razorpay-event-id');
  const adapter = getPaymentAdapter('razorpay');

  const signatureValid = adapter.verifyWebhookSignature(rawBody, signature);
  if (!signatureValid) {
    return apiError('Invalid webhook signature', 401, 'INVALID_SIGNATURE');
  }

  let parsedEvent;
  try {
    parsedEvent = adapter.parseWebhookEvent(rawBody, eventIdHeader);
  } catch {
    return apiError('Malformed webhook payload', 400, 'INVALID_JSON');
  }

  const admin = createPrivilegedServerClient();

  const { error: eventInsertErr } = await admin.from('payment_webhook_events').insert({
    provider: adapter.name,
    event_id: parsedEvent.eventId,
    event_type: parsedEvent.rawType,
    signature_valid: true,
    payload: JSON.parse(rawBody),
  });

  if (eventInsertErr?.code === '23505') {
    // Duplicate webhook delivery — safely acknowledge idempotently
    return apiOk({ received: true, duplicate: true });
  }
  if (eventInsertErr) {
    return apiError('Failed to record webhook event', 500, 'INTERNAL_ERROR');
  }

  if (
    (parsedEvent.eventType === 'payment_link.paid' || parsedEvent.eventType === 'payment.captured') &&
    parsedEvent.providerOrderId &&
    parsedEvent.providerPaymentId
  ) {
    const { data: order } = await admin
      .from('payment_orders')
      .select('id, total_payable_paise')
      .eq('provider_order_id', parsedEvent.providerOrderId)
      .maybeSingle();

    if (order) {
      if (
        typeof parsedEvent.amountPaise === 'number' &&
        parsedEvent.amountPaise !== Number(order.total_payable_paise)
      ) {
        return apiError('Captured amount mismatch', 409, 'AMOUNT_MISMATCH');
      }

      await admin.rpc('record_payment_capture', {
        p_order_id: order.id,
        p_provider_payment_id: parsedEvent.providerPaymentId,
      });
    }
  } else if (parsedEvent.eventType === 'payment.failed' && parsedEvent.providerOrderId) {
    await admin
      .from('payment_orders')
      .update({ status: 'FAILED', updated_at: new Date().toISOString() })
      .eq('provider_order_id', parsedEvent.providerOrderId)
      .in('status', ['CREATED', 'PENDING']);
  }

  return apiOk({ received: true, eventType: parsedEvent.eventType });
}
