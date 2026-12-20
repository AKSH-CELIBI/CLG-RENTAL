export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { z } from 'zod';
import { createPrivilegedServerClient, getAuthenticatedUser, getMarketplaceActor } from '@/lib/supabase-server';
import {
  apiError,
  apiOk,
  CATEGORIES,
  createItemSchema,
  mapPostgresError,
  paginationQuerySchema,
  parseJsonBody,
  verifySameOrigin,
} from '@/lib/api-validators';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { recordAuditEvent } from '@/lib/security/audit';
import type { PaginatedResponse, RentalItemDTO } from '@/lib/types/api';
import type { Category, RentalState } from '@/lib/types/marketplace';

const listItemsQuerySchema = paginationQuerySchema.extend({
  category: z.enum(CATEGORIES).optional(),
  onlyOpen: z.enum(['true', 'false']).optional(),
  mine: z.enum(['true', 'false']).optional(),
});

function mapItem(
  row: Record<string, unknown>,
  ownerCard?: { name: string; is_verified: boolean },
  isAuthenticated = true,
): RentalItemDTO {
  return {
    id: row.id as string,
    ownerId: isAuthenticated ? (row.owner_id as string) : 'campus-peer',
    ownerName: isAuthenticated ? ownerCard?.name ?? 'Campus Peer' : 'Verified Peer',
    ownerVerified: isAuthenticated ? Boolean(ownerCard?.is_verified) : false,
    institutionId: (row.institution_id as string) ?? 'tiet',
    title: row.title as string,
    category: row.category as Category,
    dailyRate: Number(row.daily_rate),
    securityDeposit: Number(row.security_deposit),
    replacementCost: Number(row.replacement_cost),
    isRentToOwnAvailable: Boolean(row.is_rent_to_own_available),
    currentState: row.current_state as RentalState,
  };
}

export async function GET(req: NextRequest) {
  const queryParsed = listItemsQuerySchema.safeParse({
    limit: req.nextUrl.searchParams.get('limit') ?? undefined,
    offset: req.nextUrl.searchParams.get('offset') ?? undefined,
    category: req.nextUrl.searchParams.get('category') || undefined,
    onlyOpen: req.nextUrl.searchParams.get('onlyOpen') || undefined,
    mine: req.nextUrl.searchParams.get('mine') || undefined,
  });

  if (!queryParsed.success) {
    return apiError(queryParsed.error.issues[0]?.message || 'Invalid query parameters', 400, 'VALIDATION_ERROR');
  }

  const { limit, offset, category, onlyOpen, mine } = queryParsed.data;
  const authUser = await getAuthenticatedUser(req);
  const actor = authUser ? await getMarketplaceActor(req) : null;

  if (mine === 'true' && !actor) {
    return apiError('Sign in with a completed profile to view your items', 401, 'UNAUTHORIZED');
  }

  const institutionId = actor?.institutionId ?? 'tiet';
  const admin = createPrivilegedServerClient();

  let query = admin
    .from('items')
    .select('*', { count: 'exact' })
    .eq('institution_id', institutionId)
    .range(offset, offset + limit - 1);

  if (category) query = query.eq('category', category);
  if (onlyOpen === 'true') query = query.in('current_state', ['AVAILABLE', 'AVAILABLE_AGAIN']);
  if (mine === 'true' && actor) query = query.eq('owner_id', actor.marketplaceUserId);

  const { data, error, count } = await query;
  if (error) return apiError('Failed to fetch items', 500, 'INTERNAL_ERROR');

  const rows = (data ?? []) as Record<string, unknown>[];
  const cardMap = new Map<string, { name: string; is_verified: boolean }>();

  if (authUser && rows.length > 0) {
    const ownerIds = Array.from(new Set(rows.map((r) => r.owner_id as string)));
    const { data: cards } = await admin.from('users').select('id, name, is_verified').in('id', ownerIds);
    for (const card of cards ?? []) {
      cardMap.set(card.id as string, { name: card.name as string, is_verified: Boolean(card.is_verified) });
    }
  }

  const payload: PaginatedResponse<RentalItemDTO> = {
    items: rows.map((row) => mapItem(row, cardMap.get(row.owner_id as string), Boolean(authUser))),
    total: count ?? rows.length,
    limit,
    offset,
  };

  return apiOk(payload, 200, {
    'Cache-Control': 'private, max-age=15, stale-while-revalidate=30',
  });
}

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    await recordAuditEvent(req, { action: 'CSRF_BLOCKED', targetType: 'item' });
    return apiError('Invalid request origin', 403, 'CSRF_FORBIDDEN');
  }

  const authUser = await getAuthenticatedUser(req);
  if (!authUser) {
    return apiError('Sign in is required to list an item', 401, 'UNAUTHORIZED');
  }

  const limited = await enforceRateLimit(req, 'item_create', authUser.id, 20, 600);
  if (limited) return limited;

  const actor = await getMarketplaceActor(req);
  if (!actor) {
    return apiError('Complete your student profile before listing items', 422, 'PROFILE_REQUIRED');
  }
  if (!actor.isVerified) {
    return apiError('Verify your institutional @thapar.edu email before listing items', 403, 'VERIFICATION_REQUIRED');
  }

  const parsed = await parseJsonBody(req, createItemSchema);
  if (!parsed.ok) return parsed.response;

  const { title, category, dailyRate, securityDeposit, replacementCost, isRentToOwnAvailable } = parsed.data;
  const admin = createPrivilegedServerClient();

  const { data, error } = await admin
    .from('items')
    .insert({
      id: `i${crypto.randomUUID()}`,
      owner_id: actor.marketplaceUserId,
      institution_id: actor.institutionId,
      title,
      category,
      daily_rate: dailyRate,
      security_deposit: securityDeposit,
      replacement_cost: replacementCost,
      is_rent_to_own_available: isRentToOwnAvailable,
      current_state: 'AVAILABLE',
    })
    .select()
    .maybeSingle();

  if (error) return mapPostgresError(error, 'Failed to list item');
  if (!data) return apiError('Failed to list item', 500, 'INTERNAL_ERROR');

  await recordAuditEvent(req, {
    actorAuthId: authUser.id,
    actorMarketplaceId: actor.marketplaceUserId,
    institutionId: actor.institutionId,
    action: 'ITEM_CREATED',
    targetType: 'item',
    targetId: data.id as string,
  });

  return apiOk(
    mapItem(data as Record<string, unknown>, { name: actor.name, is_verified: actor.isVerified }, true),
    201,
  );
}
