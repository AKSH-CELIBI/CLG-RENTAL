export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { z } from 'zod';
import { createPrivilegedServerClient, getAuthenticatedUser, getMarketplaceActor } from '@/lib/supabase-server';
import {
  apiError,
  apiOk,
  CATEGORIES,
  createRequestSchema,
  mapPostgresError,
  paginationQuerySchema,
  parseJsonBody,
  verifySameOrigin,
} from '@/lib/api-validators';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { recordAuditEvent } from '@/lib/security/audit';
import type { MarketplaceRequestDTO, PaginatedResponse } from '@/lib/types/api';
import type { Category, Urgency } from '@/lib/types/marketplace';

const listQuerySchema = paginationQuerySchema.extend({
  category: z.enum(CATEGORIES).optional(),
  q: z.string().trim().max(100).optional(),
});

function mapRequest(
  row: Record<string, unknown>,
  userCard?: { name: string; is_verified: boolean },
  isAuthenticated = true,
): MarketplaceRequestDTO {
  return {
    id: row.id as string,
    requesterId: isAuthenticated ? (row.requester_id as string) : 'campus-peer',
    requesterName: isAuthenticated ? userCard?.name ?? 'Campus Peer' : 'Verified Peer',
    requesterVerified: isAuthenticated ? Boolean(userCard?.is_verified) : false,
    institutionId: (row.institution_id as string) ?? 'tiet',
    title: row.title as string,
    category: row.category as Category,
    description: (row.description as string) ?? '',
    durationDays: Number(row.duration_days),
    maxBudgetPerDay: Number(row.max_budget_per_day),
    urgency: row.urgency as Urgency,
    createdAt: row.created_at as string,
    offersCount: Number(row.offers_count ?? 0),
  };
}

export async function GET(req: NextRequest) {
  const queryParsed = listQuerySchema.safeParse({
    limit: req.nextUrl.searchParams.get('limit') ?? undefined,
    offset: req.nextUrl.searchParams.get('offset') ?? undefined,
    category: req.nextUrl.searchParams.get('category') || undefined,
    q: req.nextUrl.searchParams.get('q') || undefined,
  });
  if (!queryParsed.success) {
    return apiError(queryParsed.error.issues[0]?.message || 'Invalid query parameters', 400, 'VALIDATION_ERROR');
  }

  const { limit, offset, category, q } = queryParsed.data;
  const authUser = await getAuthenticatedUser(req);
  const actor = authUser ? await getMarketplaceActor(req) : null;
  const institutionId = actor?.institutionId ?? 'tiet';

  const admin = createPrivilegedServerClient();
  let query = admin
    .from('requests')
    .select('*', { count: 'exact' })
    .eq('institution_id', institutionId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (category) query = query.eq('category', category);
  if (q) query = query.ilike('title', `%${q}%`);

  const { data, error, count } = await query;
  if (error) return apiError('Failed to fetch requests', 500, 'INTERNAL_ERROR');

  const rows = (data ?? []) as Record<string, unknown>[];
  const cardMap = new Map<string, { name: string; is_verified: boolean }>();

  if (authUser && rows.length > 0) {
    const requesterIds = Array.from(new Set(rows.map((r) => r.requester_id as string)));
    const { data: cards } = await admin
      .from('users')
      .select('id, name, is_verified')
      .in('id', requesterIds);
    for (const card of cards ?? []) {
      cardMap.set(card.id as string, { name: card.name as string, is_verified: Boolean(card.is_verified) });
    }
  }

  const payload: PaginatedResponse<MarketplaceRequestDTO> = {
    items: rows.map((row) => mapRequest(row, cardMap.get(row.requester_id as string), Boolean(authUser))),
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
    await recordAuditEvent(req, { action: 'CSRF_BLOCKED', targetType: 'request' });
    return apiError('Invalid request origin', 403, 'CSRF_FORBIDDEN');
  }

  const authUser = await getAuthenticatedUser(req);
  if (!authUser) {
    return apiError('Sign in is required to post a request', 401, 'UNAUTHORIZED');
  }

  const limited = await enforceRateLimit(req, 'request_create', authUser.id, 20, 600);
  if (limited) return limited;

  const actor = await getMarketplaceActor(req);
  if (!actor) {
    return apiError('Complete your student profile before posting', 422, 'PROFILE_REQUIRED');
  }
  if (!actor.isVerified) {
    return apiError('Verify your institutional @thapar.edu email before posting requests', 403, 'VERIFICATION_REQUIRED');
  }

  const parsed = await parseJsonBody(req, createRequestSchema);
  if (!parsed.ok) return parsed.response;

  const { idempotencyKey, title, category, description, durationDays, maxBudgetPerDay, urgency } = parsed.data;
  const admin = createPrivilegedServerClient();

  const newRequest = {
    id: `r${crypto.randomUUID()}`,
    requester_id: actor.marketplaceUserId,
    institution_id: actor.institutionId,
    idempotency_key: idempotencyKey,
    title,
    category,
    description,
    duration_days: durationDays,
    max_budget_per_day: maxBudgetPerDay,
    urgency,
    created_at: new Date().toISOString(),
    offers_count: 0,
  };

  const { data, error } = await admin.from('requests').insert(newRequest).select().maybeSingle();
  if (error) {
    if (error.code === '23505') {
      const { data: existing } = await admin
        .from('requests')
        .select('*')
        .eq('requester_id', actor.marketplaceUserId)
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle();
      if (existing) {
        return apiOk(mapRequest(existing as Record<string, unknown>, { name: actor.name, is_verified: actor.isVerified }, true), 200);
      }
      return apiError('Duplicate request conflict', 409, 'CONFLICT');
    }
    return mapPostgresError(error, 'Failed to create request');
  }

  if (!data) return apiError('Failed to create request', 500, 'INTERNAL_ERROR');

  await recordAuditEvent(req, {
    actorAuthId: authUser.id,
    actorMarketplaceId: actor.marketplaceUserId,
    institutionId: actor.institutionId,
    action: 'REQUEST_CREATED',
    targetType: 'request',
    targetId: newRequest.id,
  });

  return apiOk(
    mapRequest(data as Record<string, unknown>, { name: actor.name, is_verified: actor.isVerified }, true),
    201,
  );
}
