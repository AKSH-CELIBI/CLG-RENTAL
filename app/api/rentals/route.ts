export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { createPrivilegedServerClient, getAuthenticatedUser, getMarketplaceActor } from '@/lib/supabase-server';
import {
  apiError,
  apiOk,
  createRentalSchema,
  mapPostgresError,
  paginationQuerySchema,
  parseJsonBody,
  verifySameOrigin,
} from '@/lib/api-validators';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { recordAuditEvent } from '@/lib/security/audit';
import { createNotification } from '@/lib/notifications';
import type { PaginatedResponse, RentalContractDTO } from '@/lib/types/api';
import type { RentalState } from '@/lib/types/marketplace';

function mapContract(
  row: Record<string, unknown>,
  itemTitles?: Map<string, string>,
  userNames?: Map<string, string>,
): RentalContractDTO {
  const itemId = row.item_id as string;
  const borrowerId = row.borrower_id as string;
  const ownerId = row.owner_id as string;
  return {
    id: row.id as string,
    itemId,
    itemTitle: itemTitles?.get(itemId),
    borrowerId,
    borrowerName: userNames?.get(borrowerId),
    ownerId,
    ownerName: userNames?.get(ownerId),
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

export async function GET(req: NextRequest) {
  const authUser = await getAuthenticatedUser(req);
  if (!authUser) {
    return apiError('Sign in is required to view your rental contracts', 401, 'UNAUTHORIZED');
  }

  const queryParsed = paginationQuerySchema.safeParse({
    limit: req.nextUrl.searchParams.get('limit') ?? undefined,
    offset: req.nextUrl.searchParams.get('offset') ?? undefined,
  });
  if (!queryParsed.success) {
    return apiError(queryParsed.error.issues[0]?.message || 'Invalid query parameters', 400, 'VALIDATION_ERROR');
  }

  const { limit, offset } = queryParsed.data;
  const admin = createPrivilegedServerClient();

  const { data, error, count } = await admin
    .from('contracts')
    .select('*', { count: 'exact' })
    .or(`borrower_auth_id.eq.${authUser.id},owner_auth_id.eq.${authUser.id}`)
    .order('updated_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) return apiError('Failed to fetch contracts', 500, 'INTERNAL_ERROR');

  const rows = (data ?? []) as Record<string, unknown>[];
  const itemTitles = new Map<string, string>();
  const userNames = new Map<string, string>();

  if (rows.length > 0) {
    const itemIds = Array.from(new Set(rows.map((r) => r.item_id as string)));
    const userIds = Array.from(
      new Set(rows.flatMap((r) => [r.borrower_id as string, r.owner_id as string])),
    );

    const [itemsRes, usersRes] = await Promise.all([
      admin.from('items').select('id, title').in('id', itemIds),
      admin.from('users').select('id, name').in('id', userIds),
    ]);

    for (const item of itemsRes.data ?? []) {
      itemTitles.set(item.id as string, item.title as string);
    }
    for (const u of usersRes.data ?? []) {
      userNames.set(u.id as string, u.name as string);
    }
  }

  const payload: PaginatedResponse<RentalContractDTO> = {
    items: rows.map((row) => mapContract(row, itemTitles, userNames)),
    total: count ?? rows.length,
    limit,
    offset,
  };

  return apiOk(payload);
}

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    await recordAuditEvent(req, { action: 'CSRF_BLOCKED', targetType: 'contract' });
    return apiError('Invalid request origin', 403, 'CSRF_FORBIDDEN');
  }

  const authUser = await getAuthenticatedUser(req);
  if (!authUser) {
    return apiError('Sign in is required to request a rental', 401, 'UNAUTHORIZED');
  }

  const limited = await enforceRateLimit(req, 'rental_create', authUser.id, 20, 600);
  if (limited) return limited;

  const actor = await getMarketplaceActor(req);
  if (!actor) {
    return apiError('Complete your student profile before requesting a rental', 422, 'PROFILE_REQUIRED');
  }
  if (!actor.isVerified) {
    return apiError('Verify your institutional @thapar.edu email before renting', 403, 'VERIFICATION_REQUIRED');
  }

  const parsed = await parseJsonBody(req, createRentalSchema);
  if (!parsed.ok) return parsed.response;

  const { itemId, startDate, endDate, requestId } = parsed.data;
  const admin = createPrivilegedServerClient();

  const { data: contractData, error: contractError } = await admin.rpc('create_rental_request', {
    p_item_id: itemId,
    p_borrower_auth_id: authUser.id,
    p_start_date: startDate,
    p_end_date: endDate,
    p_request_id: requestId ?? null,
  });

  if (contractError) {
    return mapPostgresError(contractError, 'Rental could not be created');
  }
  if (!contractData) {
    return apiError('Rental could not be created', 500, 'INTERNAL_ERROR');
  }

  const mapped = mapContract(contractData as Record<string, unknown>);
  const rawRow = contractData as Record<string, unknown>;
  await createNotification({
    recipientAuthId: rawRow.owner_auth_id as string | undefined,
    institutionId: mapped.institutionId,
    type: 'CONTRACT_UPDATE',
    title: 'New rental request received',
    body: `${actor.name.split(' ')[0]} requested your item (${startDate} → ${endDate}).`,
    link: '/rentals',
  });
  await recordAuditEvent(req, {
    actorAuthId: authUser.id,
    actorMarketplaceId: actor.marketplaceUserId,
    institutionId: actor.institutionId,
    action: 'RENTAL_CREATED',
    targetType: 'contract',
    targetId: mapped.id,
    metadata: { itemId, startDate, endDate },
  });

  return apiOk(mapped, 201);
}
