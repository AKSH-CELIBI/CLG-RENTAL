export type PaymentProviderName = 'razorpay';

export interface SplitCalculationPaise {
  rentalFeePaise: number;
  depositPaise: number;
  platformFeePaise: number;
  ownerPayoutPaise: number;
  totalPayablePaise: number;
}

/**
 * Calculates all monetary splits in integer paise (1 INR = 100 paise).
 * Platform keeps 20% (2000 bps) of the rental fee ONLY; refundable security deposit has 0% commission.
 */
export function calculateSplitPaise(
  dailyRateInr: number,
  durationDays: number,
  depositInr: number,
  commissionBps = 2000,
): SplitCalculationPaise {
  if (dailyRateInr < 0 || depositInr < 0 || durationDays < 1) {
    throw new Error('Invalid monetary parameters for split calculation');
  }
  const dailyRatePaise = Math.round(dailyRateInr * 100);
  const depositPaise = Math.round(depositInr * 100);
  const rentalFeePaise = dailyRatePaise * Math.trunc(durationDays);
  const platformFeePaise = Math.round((rentalFeePaise * commissionBps) / 10_000);
  const ownerPayoutPaise = rentalFeePaise - platformFeePaise;
  const totalPayablePaise = rentalFeePaise + depositPaise;

  return {
    rentalFeePaise,
    depositPaise,
    platformFeePaise,
    ownerPayoutPaise,
    totalPayablePaise,
  };
}

export interface HostedCheckoutRequest {
  orderId: string;
  contractId: string;
  amountPaise: number;
  currency: 'INR';
  description: string;
  customerEmail: string;
  customerName: string;
  callbackUrl: string;
  idempotencyKey: string;
}

export interface HostedCheckoutResult {
  providerOrderId: string;
  checkoutUrl: string;
}

export interface WebhookParsedEvent {
  eventId: string;
  eventType:
    | 'payment_link.paid'
    | 'payment.captured'
    | 'payment.failed'
    | 'refund.processed'
    | 'ignored';
  providerOrderId?: string;
  providerPaymentId?: string;
  providerRefundId?: string;
  amountPaise?: number;
  rawType: string;
}

export interface RefundRequest {
  providerPaymentId: string;
  amountPaise: number;
  idempotencyKey: string;
  reason: string;
}

export interface RefundResult {
  providerRefundId: string;
  status: string;
}

export interface PaymentStatusResult {
  status: 'captured' | 'failed' | 'pending' | 'refunded';
  providerPaymentId?: string;
  amountPaise?: number;
}

export interface PaymentProviderAdapter {
  readonly name: PaymentProviderName;
  createHostedCheckout(input: HostedCheckoutRequest): Promise<HostedCheckoutResult>;
  verifyWebhookSignature(rawBody: string, signatureHeader: string | null): boolean;
  parseWebhookEvent(rawBody: string, eventIdHeader?: string | null): WebhookParsedEvent;
  createRefund(input: RefundRequest): Promise<RefundResult>;
  fetchOrderOrPaymentStatus(providerOrderId: string, providerPaymentId?: string | null): Promise<PaymentStatusResult>;
}
