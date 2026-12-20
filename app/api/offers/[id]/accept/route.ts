export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { createPrivilegedServerClient, getAuthenticatedUser } from '@/lib/supabase-server';
import {
  acceptOfferSchema,
  apiError,
  apiOk,
  idSchema,
  mapPostgresError,
  parseJsonBody,
  verifySameOrigin,
} from '@/lib/api-validators';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { recordAuditEvent } from '@/lib/security/audit';
import type { RentalContractDTO } from '@/lib/types/api';
import type { RentalState } from '@/lib/types/marketplace';

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const params = await ctx.params;
  if (!verifySameOrigin(req)) {
    await recordAuditEvent(req, { action: 'CSRF_BLOCKED', targetType: 'offer', targetId: params.id });
    return apiError('Invalid request origin', 403, 'CSRF_FORBIDDEN');
  }

  const authUser = await getAuthenticatedUser(req);
  if (!authUser) {
    return apiError('Sign in is required to accept an offer', 401, 'UNAUTHORIZED');
  }

  const limited = await enforceRateLimit(req, 'offer_accept', authUser.id, 15, 600);
  if (limited) return limited;

  const idCheck = idSchema.safeParse(params.id);
  if (!idCheck.success) {
    return apiError('Invalid offer ID', 400, 'VALIDATION_ERROR');
  }

  const parsed = await parseJsonBody(req, acceptOfferSchema);
  if (!parsed.ok) return parsed.response;

  const admin = createPrivilegedServerClient();
  const { data, error } = await admin.rpc('accept_rental_offer', {
    p_offer_id: idCheck.data,
    p_requester_auth_id: authUser.id,
    p_start_date: parsed.data.startDate,
    p_end_date: parsed.data.endDate,
  });

  if (error) return mapPostgresError(error, 'Could not accept offer');
  if (!data) return apiError('Could not accept offer', 500, 'INTERNAL_ERROR');

  const row = data as Record<string, unknown>;
  const dto: RentalContractDTO = {
    id: row.id as string,
    itemId: row.item_id as string,
    borrowerId: row.borrower_id as string,
    ownerId: row.owner_id as string,
    institutionId: (row.institution_id as string) ?? 'tiet',
    requestId: (row.request_id as string | null) ?? null,
    startDate: row.start_date as string,
    endDate: row.end_date as string,
    agreedDailyRate: Number(row.agreed_daily_rate),
    depositAmount: Number(row.deposit_amount),
    state: row.state as RentalState,
    eSignatureHash: (row.e_signature_hash as string) || '',
    rejectedReason: (row.rejected_reason as string | null) ?? null,
  };

  await recordAuditEvent(req, {
    actorAuthId: authUser.id,
    institutionId: dto.institutionId,
    action: 'OFFER_ACCEPTED',
    targetType: 'contract',
    targetId: dto.id,
    metadata: { offerId: idCheck.data },
  });

  return apiOk(dto, 201);
}
