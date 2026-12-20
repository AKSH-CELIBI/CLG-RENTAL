export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { z } from 'zod';
import { createPrivilegedServerClient, getAuthenticatedUser, getMarketplaceActor } from '@/lib/supabase-server';
import {
  apiError,
  apiOk,
  mapPostgresError,
  parseJsonBody,
  resolveDisputeSchema,
  verifySameOrigin,
} from '@/lib/api-validators';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { recordAuditEvent } from '@/lib/security/audit';
import { createNotification } from '@/lib/notifications';
import type { DisputeDTO } from '@/lib/types/api';

const uuidSchema = z.string().uuid('Invalid dispute UUID');

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const params = await ctx.params;
  if (!verifySameOrigin(req)) return apiError('Invalid request origin', 403, 'CSRF_FORBIDDEN');

  const authUser = await getAuthenticatedUser(req);
  if (!authUser) return apiError('Sign in is required', 401, 'UNAUTHORIZED');

  const actor = await getMarketplaceActor(req);
  if (!actor || actor.role !== 'ADMIN') {
    return apiError('Admin privileges required', 403, 'FORBIDDEN');
  }

  const limited = await enforceRateLimit(req, 'admin_dispute_resolve', authUser.id, 30, 600);
  if (limited) return limited;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return apiError('Invalid dispute ID', 400, 'VALIDATION_ERROR');

  const parsed = await parseJsonBody(req, resolveDisputeSchema);
  if (!parsed.ok) return parsed.response;

  const admin = createPrivilegedServerClient();
  const { data, error } = await admin.rpc('resolve_contract_dispute', {
    p_dispute_id: idCheck.data,
    p_admin_auth_id: authUser.id,
    p_resolution_status: parsed.data.status,
    p_resolution_notes: parsed.data.resolutionNotes,
  });

  if (error) return mapPostgresError(error, 'Could not resolve dispute');
  if (!data) return apiError('Dispute not found', 404, 'NOT_FOUND');

  const row = data as Record<string, unknown>;
  const { data: contract } = await admin
    .from('contracts')
    .select('borrower_auth_id, owner_auth_id, institution_id')
    .eq('id', row.contract_id as string)
    .maybeSingle();

  if (contract) {
    await Promise.all([
      createNotification({
        recipientAuthId: contract.borrower_auth_id,
        institutionId: contract.institution_id ?? 'tiet',
        type: 'DISPUTE_UPDATE',
        title: `Dispute resolved (${row.status as string})`,
        body: parsed.data.resolutionNotes.slice(0, 120),
        link: '/rentals',
      }),
      createNotification({
        recipientAuthId: contract.owner_auth_id,
        institutionId: contract.institution_id ?? 'tiet',
        type: 'DISPUTE_UPDATE',
        title: `Dispute resolved (${row.status as string})`,
        body: parsed.data.resolutionNotes.slice(0, 120),
        link: '/rentals',
      }),
    ]);
  }

  await recordAuditEvent(req, {
    actorAuthId: authUser.id,
    actorMarketplaceId: actor.marketplaceUserId,
    institutionId: actor.institutionId,
    action: 'CONTRACT_TRANSITION',
    targetType: 'dispute_resolution',
    targetId: idCheck.data,
    metadata: { status: parsed.data.status },
  });

  const dto: DisputeDTO = {
    id: row.id as string,
    contractId: row.contract_id as string,
    reporterId: row.reporter_id as string,
    category: row.category as DisputeDTO['category'],
    description: row.description as string,
    status: row.status as DisputeDTO['status'],
    resolutionNotes: (row.resolution_notes as string | null) ?? null,
    createdAt: row.created_at as string,
    resolvedAt: (row.resolved_at as string | null) ?? null,
  };

  return apiOk(dto);
}
