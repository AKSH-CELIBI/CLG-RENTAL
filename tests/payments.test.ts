import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { isClientPaymentsEnabled, isPaymentsEnabled } from '@/lib/payments/feature-flag';
import { RazorpayAdapter } from '@/lib/payments/razorpay-adapter';
import { calculateSplitPaise } from '@/lib/payments/types';

describe('Payments feature flag and integer-paise math', () => {
  it('defaults payments feature flag strictly to OFF', () => {
    expect(isPaymentsEnabled()).toBe(false);
    expect(isClientPaymentsEnabled()).toBe(false);
  });

  it('computes 20% commission on rental fee only and 0% on security deposit in integer paise', () => {
    const split = calculateSplitPaise(45, 3, 500, 2000);
    // 45 INR * 3 days = 135 INR = 13500 paise
    expect(split.rentalFeePaise).toBe(13500);
    // 20% of 13500 = 2700 paise; 80% = 10800 paise
    expect(split.platformFeePaise).toBe(2700);
    expect(split.ownerPayoutPaise).toBe(10800);
    expect(split.platformFeePaise + split.ownerPayoutPaise).toBe(split.rentalFeePaise);
    // Deposit 500 INR = 50000 paise untouched
    expect(split.depositPaise).toBe(50000);
    expect(split.totalPayablePaise).toBe(63500);
  });

  it('maintains exact split sum even for odd paise amounts', () => {
    const split = calculateSplitPaise(33.33, 1, 100, 2000);
    expect(Number.isInteger(split.platformFeePaise)).toBe(true);
    expect(Number.isInteger(split.ownerPayoutPaise)).toBe(true);
    expect(split.platformFeePaise + split.ownerPayoutPaise).toBe(split.rentalFeePaise);
  });
});

describe('Razorpay webhook signature verification', () => {
  const adapter = new RazorpayAdapter();
  const secret = 'test_webhook_secret_123';
  const payload = JSON.stringify({
    event: 'payment_link.paid',
    payload: {
      payment_link: { entity: { id: 'plink_123' } },
      payment: { entity: { id: 'pay_456', amount: 63500 } },
    },
  });

  it('accepts valid timing-safe HMAC-SHA256 webhook signature', () => {
    const sig = createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
    expect(adapter.verifyWebhookSignature(payload, sig, secret)).toBe(true);
    const parsed = adapter.parseWebhookEvent(payload, 'evt_1');
    expect(parsed.eventType).toBe('payment_link.paid');
    expect(parsed.providerOrderId).toBe('plink_123');
    expect(parsed.providerPaymentId).toBe('pay_456');
  });

  it('rejects tampered payload or invalid signature', () => {
    const sig = createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
    expect(adapter.verifyWebhookSignature(payload + ' ', sig, secret)).toBe(false);
    expect(adapter.verifyWebhookSignature(payload, 'deadbeef', secret)).toBe(false);
    expect(adapter.verifyWebhookSignature(payload, null, secret)).toBe(false);
  });
});
