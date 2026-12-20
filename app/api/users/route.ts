export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { createPrivilegedServerClient, getAuthenticatedUser, getMarketplaceActor } from '@/lib/supabase-server';
import { apiError, apiOk, paginationQuerySchema } from '@/lib/api-validators';
import type { CampusUserCardDTO, PaginatedResponse } from '@/lib/types/api';

function mapUserCard(row: Record<string, unknown>): CampusUserCardDTO {
  return {
    id: row.id as string,
    institutionId: (row.institution_id as string) ?? 'tiet',
    name: row.name as string,
    department: row.department as string,
    academicYear: Number(row.academic_year),
    isVerified: Boolean(row.is_verified),
    trustScore: Number(row.trust_score),
  };
}

export async function GET(req: NextRequest) {
  const authUser = await getAuthenticatedUser(req);
  if (!authUser) {
    return apiError('Sign in is required to view campus members', 401, 'UNAUTHORIZED');
  }

  const queryParsed = paginationQuerySchema.safeParse({
    limit: req.nextUrl.searchParams.get('limit') ?? undefined,
    offset: req.nextUrl.searchParams.get('offset') ?? undefined,
  });
  if (!queryParsed.success) {
    return apiError(queryParsed.error.issues[0]?.message || 'Invalid query parameters', 400, 'VALIDATION_ERROR');
  }

  const actor = await getMarketplaceActor(req);
  const institutionId = actor?.institutionId ?? 'tiet';
  const { limit, offset } = queryParsed.data;

  const admin = createPrivilegedServerClient();
  const { data, error, count } = await admin
    .from('users')
    .select('id, institution_id, name, department, academic_year, is_verified, trust_score', { count: 'exact' })
    .eq('institution_id', institutionId)
    .order('name', { ascending: true })
    .range(offset, offset + limit - 1);

  if (error) return apiError('Failed to fetch campus members', 500, 'INTERNAL_ERROR');

  const rows = (data ?? []) as Record<string, unknown>[];
  const payload: PaginatedResponse<CampusUserCardDTO> = {
    items: rows.map(mapUserCard),
    total: count ?? rows.length,
    limit,
    offset,
  };

  return apiOk(payload);
}
