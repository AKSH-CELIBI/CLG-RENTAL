export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { getAuthenticatedUser, getMarketplaceActor } from '@/lib/supabase-server';
import {
  apiError,
  apiOk,
  createPaymentOrderSchema,
  parseJsonBody,
  verifySameOrigin,
} from '@/lib/api-validators';
import { isPaymentsEnabled } from '@/lib/payments/feature-flag';
import { createHostedOrderForContract } from '@/lib/payments/service';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { recordAuditEvent } from '@/lib/security/audit';

export async function POST(req: NextRequest) {
  if (!isPaymentsEnabled()) {
    return apiError(
      'Platform payments are currently disabled. Use Direct UPI settlement with 0% fee.',
      503,
      'PAYMENTS_DISABLED',
    );
  }

  if (!verifySameOrigin(req)) {
    await recordAuditEvent(req, { action: 'CSRF_BLOCKED', targetType: 'payment_order' });
    return apiError('Invalid request origin', 403, 'CSRF_FORBIDDEN');
  }

  const authUser = await getAuthenticatedUser(req);
  if (!authUser) {
    return apiError('Sign in is required', 401, 'UNAUTHORIZED');
  }

  const limited = await enforceRateLimit(req, 'payment_order', authUser.id, 10, 600);
  if (limited) return limited;

  const actor = await getMarketplaceActor(req);
  if (!actor || !actor.isVerified) {
    return apiError('Verified student profile is required', 403, 'VERIFICATION_REQUIRED');
  }

  const parsed = await parseJsonBody(req, createPaymentOrderSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const callbackBaseUrl = `${req.nextUrl.protocol}//${req.nextUrl.host}`;
    const order = await createHostedOrderForContract({
      contractId: parsed.data.contractId,
      borrowerAuthId: authUser.id,
      borrowerEmail: authUser.email || '',
      borrowerName: actor.name,
      idempotencyKey: parsed.data.idempotencyKey,
      callbackBaseUrl,
    });

    await recordAuditEvent(req, {
      actorAuthId: authUser.id,
      actorMarketplaceId: actor.marketplaceUserId,
      institutionId: actor.institutionId,
      action: 'RENTAL_CREATED',
      targetType: 'payment_order',
      targetId: String(order.id),
      metadata: {
        contractId: parsed.data.contractId,
        totalPayablePaise: Number(order.total_payable_paise),
      },
    });

    return apiOk({
      orderId: order.id,
      contractId: order.contract_id,
      checkoutUrl: order.checkout_url,
      totalPayablePaise: Number(order.total_payable_paise),
      rentalFeePaise: Number(order.rental_fee_paise),
      depositPaise: Number(order.deposit_paise),
      platformFeePaise: Number(order.platform_fee_paise),
      ownerPayoutPaise: Number(order.owner_payout_paise),
      status: order.status,
    }, 201);
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    const message = err instanceof Error ? err.message : 'Could not create payment order';
    return apiError(message, status);
  }
}
