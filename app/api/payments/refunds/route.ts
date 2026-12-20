export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { getAuthenticatedUser } from '@/lib/supabase-server';
import {
  apiError,
  apiOk,
  createRefundSchema,
  parseJsonBody,
  verifySameOrigin,
} from '@/lib/api-validators';
import { isPaymentsEnabled } from '@/lib/payments/feature-flag';
import { processPaymentRefund } from '@/lib/payments/service';
import { enforceRateLimit } from '@/lib/security/rate-limit';

export async function POST(req: NextRequest) {
  if (!isPaymentsEnabled()) {
    return apiError('Platform payments are disabled', 503, 'PAYMENTS_DISABLED');
  }

  if (!verifySameOrigin(req)) {
    return apiError('Invalid request origin', 403, 'CSRF_FORBIDDEN');
  }

  const authUser = await getAuthenticatedUser(req);
  if (!authUser) {
    return apiError('Sign in is required', 401, 'UNAUTHORIZED');
  }

  const limited = await enforceRateLimit(req, 'payment_refund', authUser.id, 10, 600);
  if (limited) return limited;

  const parsed = await parseJsonBody(req, createRefundSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const updated = await processPaymentRefund({
      orderId: parsed.data.orderId,
      actorAuthId: authUser.id,
      refundRentalPaise: parsed.data.refundRentalPaise,
      refundDepositPaise: parsed.data.refundDepositPaise,
      idempotencyKey: parsed.data.idempotencyKey,
      reason: parsed.data.reason,
    });

    return apiOk({ order: updated });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    const message = err instanceof Error ? err.message : 'Refund failed';
    return apiError(message, status);
  }
}
