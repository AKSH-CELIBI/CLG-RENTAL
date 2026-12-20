export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { z } from 'zod';
import { createPrivilegedServerClient, getAuthenticatedUser, getMarketplaceActor } from '@/lib/supabase-server';
import {
  apiError,
  apiOk,
  createOfferSchema,
  idSchema,
  mapPostgresError,
  parseJsonBody,
  verifySameOrigin,
} from '@/lib/api-validators';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { recordAuditEvent } from '@/lib/security/audit';
import { createNotification } from '@/lib/notifications';
import type { RentalOfferDTO } from '@/lib/types/api';
import type { OfferStatus } from '@/lib/types/marketplace';

const listOffersQuerySchema = z.object({
  requestId: idSchema,
});

function mapOffer(
  row: Record<string, unknown>,
  itemTitles?: Map<string, string>,
  ownerNames?: Map<string, string>,
): RentalOfferDTO {
  const itemId = row.item_id as string;
  const ownerId = row.owner_id as string;
  return {
    id: row.id as string,
    requestId: row.request_id as string,
    itemId,
    itemTitle: itemTitles?.get(itemId),
    ownerId,
    ownerName: ownerNames?.get(ownerId),
    proposedDailyRate: Number(row.proposed_daily_rate),
    message: (row.message as string) ?? '',
    status: row.status as OfferStatus,
    createdAt: row.created_at as string,
  };
}

export async function GET(req: NextRequest) {
  const authUser = await getAuthenticatedUser(req);
  if (!authUser) {
    return apiError('Sign in is required to view offers', 401, 'UNAUTHORIZED');
  }

  const actor = await getMarketplaceActor(req);
  if (!actor) {
    return apiOk([] as RentalOfferDTO[]);
  }

  const queryParsed = listOffersQuerySchema.safeParse({
    requestId: req.nextUrl.searchParams.get('requestId'),
  });
  if (!queryParsed.success) {
    return apiError('Valid requestId query parameter is required', 400, 'VALIDATION_ERROR');
  }

  const admin = createPrivilegedServerClient();
  const { data: reqRow } = await admin
    .from('requests')
    .select('id, requester_id')
    .eq('id', queryParsed.data.requestId)
    .maybeSingle();

  if (!reqRow) {
    return apiError('Request not found', 404, 'NOT_FOUND');
  }

  let query = admin
    .from('offers')
    .select('*')
    .eq('request_id', queryParsed.data.requestId)
    .order('created_at', { ascending: false });

  // Only the request creator sees all offers; other users see only offers they submitted
  if (reqRow.requester_id !== actor.marketplaceUserId) {
    query = query.eq('owner_auth_id', authUser.id);
  }

  const { data, error } = await query;
  if (error) return apiError('Failed to fetch offers', 500, 'INTERNAL_ERROR');

  const rows = (data ?? []) as Record<string, unknown>[];
  const itemTitles = new Map<string, string>();
  const ownerNames = new Map<string, string>();

  if (rows.length > 0) {
    const itemIds = Array.from(new Set(rows.map((r) => r.item_id as string)));
    const ownerIds = Array.from(new Set(rows.map((r) => r.owner_id as string)));
    const [itemsRes, usersRes] = await Promise.all([
      admin.from('items').select('id, title').in('id', itemIds),
      admin.from('users').select('id, name').in('id', ownerIds),
    ]);
    for (const i of itemsRes.data ?? []) itemTitles.set(i.id as string, i.title as string);
    for (const u of usersRes.data ?? []) ownerNames.set(u.id as string, u.name as string);
  }

  return apiOk(rows.map((r) => mapOffer(r, itemTitles, ownerNames)));
}

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    await recordAuditEvent(req, { action: 'CSRF_BLOCKED', targetType: 'offer' });
    return apiError('Invalid request origin', 403, 'CSRF_FORBIDDEN');
  }

  const authUser = await getAuthenticatedUser(req);
  if (!authUser) {
    return apiError('Sign in is required to send an offer', 401, 'UNAUTHORIZED');
  }

  const limited = await enforceRateLimit(req, 'offer_create', authUser.id, 25, 600);
  if (limited) return limited;

  const actor = await getMarketplaceActor(req);
  if (!actor) {
    return apiError('Complete your student profile before offering an item', 422, 'PROFILE_REQUIRED');
  }
  if (!actor.isVerified) {
    return apiError('Verify your institutional @thapar.edu email before offering items', 403, 'VERIFICATION_REQUIRED');
  }

  const parsed = await parseJsonBody(req, createOfferSchema);
  if (!parsed.ok) return parsed.response;

  const { requestId, itemId, proposedDailyRate, message } = parsed.data;
  const admin = createPrivilegedServerClient();

  const { data, error } = await admin.rpc('create_rental_offer', {
    p_request_id: requestId,
    p_item_id: itemId,
    p_owner_auth_id: authUser.id,
    p_proposed_daily_rate: proposedDailyRate,
    p_message: message,
  });

  if (error) return mapPostgresError(error, 'Failed to create offer');
  if (!data) return apiError('Failed to create offer', 500, 'INTERNAL_ERROR');

  const mapped = mapOffer(data as Record<string, unknown>);
  const { data: reqInfo } = await admin
    .from('requests')
    .select('title, requester_id')
    .eq('id', requestId)
    .maybeSingle();
  if (reqInfo?.requester_id) {
    const { data: reqOwner } = await admin
      .from('users')
      .select('auth_user_id')
      .eq('id', reqInfo.requester_id)
      .maybeSingle();
    await createNotification({
      recipientAuthId: reqOwner?.auth_user_id,
      institutionId: actor.institutionId,
      type: 'OFFER_RECEIVED',
      title: 'New offer on your request',
      body: `${actor.name.split(' ')[0]} offered an item for ₹${proposedDailyRate}/day on "${reqInfo.title}".`,
      link: '/requests',
    });
  }
  await recordAuditEvent(req, {
    actorAuthId: authUser.id,
    actorMarketplaceId: actor.marketplaceUserId,
    institutionId: actor.institutionId,
    action: 'OFFER_CREATED',
    targetType: 'offer',
    targetId: mapped.id,
    metadata: { requestId, itemId },
  });

  return apiOk(mapped, 201);
}
