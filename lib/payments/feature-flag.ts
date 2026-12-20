/**
 * Payments feature flag — strictly OFF by default unless explicitly set to 'true'.
 */
export function isPaymentsEnabled(): boolean {
  return process.env.PAYMENTS_ENABLED === 'true';
}

export function isClientPaymentsEnabled(): boolean {
  return process.env.NEXT_PUBLIC_PAYMENTS_ENABLED === 'true';
}
