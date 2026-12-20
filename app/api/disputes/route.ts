export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { createPrivilegedServerClient, getAuthenticatedUser, getMarketplaceActor } from '@/lib/supabase-server';
import {
  apiError,
  apiOk,
  createDisputeSchema,
  mapPostgresError,
  parseJsonBody,
  verifySameOrigin,
} from '@/lib/api-validators';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { recordAuditEvent } from '@/lib/security/audit';
import { createNotification } from '@/lib/notifications';
import type { DisputeDTO } from '@/lib/types/api';

function mapDispute(row: Record<string, unknown>): DisputeDTO {
  return {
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
}

export async function GET(req: NextRequest) {
  const authUser = await getAuthenticatedUser(req);
  if (!authUser) return apiError('Sign in is required', 401, 'UNAUTHORIZED');

  const actor = await getMarketplaceActor(req);
  if (!actor) return apiOk([] as DisputeDTO[]);

  const admin = createPrivilegedServerClient();

  if (actor.role === 'ADMIN') {
    const { data, error } = await admin
      .from('disputes')
      .select('*')
      .eq('institution_id', actor.institutionId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) return apiError('Failed to fetch disputes', 500, 'INTERNAL_ERROR');
    return apiOk((data ?? []).map((r) => mapDispute(r as Record<string, unknown>)));
  }

  const { data: myContracts } = await admin
    .from('contracts')
    .select('id')
    .or(`borrower_auth_id.eq.${authUser.id},owner_auth_id.eq.${authUser.id}`);

  const contractIds = (myContracts ?? []).map((c) => c.id as string);
  if (contractIds.length === 0) return apiOk([] as DisputeDTO[]);

  const { data, error } = await admin
    .from('disputes')
    .select('*')
    .in('contract_id', contractIds)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) return apiError('Failed to fetch disputes', 500, 'INTERNAL_ERROR');
  return apiOk((data ?? []).map((r) => mapDispute(r as Record<string, unknown>)));
}

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) return apiError('Invalid request origin', 403, 'CSRF_FORBIDDEN');

  const authUser = await getAuthenticatedUser(req);
  if (!authUser) return apiError('Sign in is required', 401, 'UNAUTHORIZED');

  const limited = await enforceRateLimit(req, 'dispute_create', authUser.id, 10, 900);
  if (limited) return limited;

  const parsed = await parseJsonBody(req, createDisputeSchema);
  if (!parsed.ok) return parsed.response;

  const admin = createPrivilegedServerClient();
  const { data, error } = await admin.rpc('open_contract_dispute', {
    p_contract_id: parsed.data.contractId,
    p_reporter_auth_id: authUser.id,
    p_category: parsed.data.category,
    p_description: parsed.data.description,
  });

  if (error) return mapPostgresError(error, 'Could not open dispute');
  if (!data) return apiError('Could not open dispute', 500, 'INTERNAL_ERROR');

  const dispute = mapDispute(data as Record<string, unknown>);

  const { data: contract } = await admin
    .from('contracts')
    .select('borrower_auth_id, owner_auth_id, institution_id')
    .eq('id', dispute.contractId)
    .maybeSingle();

  const counterpartyAuthId =
    contract && authUser.id === contract.borrower_auth_id
      ? contract.owner_auth_id
      : contract?.borrower_auth_id;

  await createNotification({
    recipientAuthId: counterpartyAuthId,
    institutionId: contract?.institution_id ?? 'tiet',
    type: 'DISPUTE_UPDATE',
    title: 'Problem reported on rental contract',
    body: `Category: ${dispute.category}. An admin will review the contract.`,
    link: '/rentals',
  });

  await recordAuditEvent(req, {
    actorAuthId: authUser.id,
    institutionId: contract?.institution_id ?? 'tiet',
    action: 'CONTRACT_TRANSITION',
    targetType: 'dispute',
    targetId: dispute.id,
    metadata: { contractId: dispute.contractId, category: dispute.category },
  });

  return apiOk(dispute, 201);
}
