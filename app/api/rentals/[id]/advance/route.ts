export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { createPrivilegedServerClient, getAuthenticatedUser } from '@/lib/supabase-server';
import {
  apiError,
  apiOk,
  contractTransitionSchema,
  idSchema,
  mapPostgresError,
  parseJsonBody,
  verifySameOrigin,
} from '@/lib/api-validators';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { recordAuditEvent } from '@/lib/security/audit';
import { createNotification } from '@/lib/notifications';
import type { RentalContractDTO } from '@/lib/types/api';
import type { RentalState } from '@/lib/types/marketplace';

function mapContract(row: Record<string, unknown>): RentalContractDTO {
  return {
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
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const params = await ctx.params;
  if (!verifySameOrigin(req)) {
    await recordAuditEvent(req, { action: 'CSRF_BLOCKED', targetType: 'contract', targetId: params.id });
    return apiError('Invalid request origin', 403, 'CSRF_FORBIDDEN');
  }

  const authUser = await getAuthenticatedUser(req);
  if (!authUser) {
    return apiError('Sign in is required to update a contract', 401, 'UNAUTHORIZED');
  }

  const limited = await enforceRateLimit(req, 'contract_transition', authUser.id, 30, 600);
  if (limited) return limited;

  const idCheck = idSchema.safeParse(params.id);
  if (!idCheck.success) {
    return apiError('Invalid contract ID', 400, 'VALIDATION_ERROR');
  }

  const parsed = await parseJsonBody(req, contractTransitionSchema);
  if (!parsed.ok) return parsed.response;

  const admin = createPrivilegedServerClient();
  const { data: updated, error } = await admin.rpc('transition_rental_contract', {
    p_contract_id: idCheck.data,
    p_actor_auth_id: authUser.id,
    p_action: parsed.data.action,
    p_reason: parsed.data.reason ?? null,
  });

  if (error) {
    return mapPostgresError(error, 'Contract could not be updated');
  }
  if (!updated) {
    return apiError('Contract not found', 404, 'NOT_FOUND');
  }

  const rawRow = updated as Record<string, unknown>;
  const mapped = mapContract(rawRow);
  const recipientAuthId =
    authUser.id === rawRow.borrower_auth_id
      ? (rawRow.owner_auth_id as string | undefined)
      : (rawRow.borrower_auth_id as string | undefined);

  await createNotification({
    recipientAuthId,
    institutionId: mapped.institutionId,
    type: 'CONTRACT_UPDATE',
    title: `Rental contract updated: ${mapped.state}`,
    body: `Action ${parsed.data.action} was completed.`,
    link: '/rentals',
  });
  await recordAuditEvent(req, {
    actorAuthId: authUser.id,
    institutionId: mapped.institutionId,
    action: 'CONTRACT_TRANSITION',
    targetType: 'contract',
    targetId: mapped.id,
    metadata: { action: parsed.data.action, nextState: mapped.state },
  });

  return apiOk(mapped);
}
