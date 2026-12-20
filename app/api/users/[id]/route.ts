export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { createPrivilegedServerClient, getAuthenticatedUser, getMarketplaceActor } from '@/lib/supabase-server';
import { apiError, apiOk, idSchema } from '@/lib/api-validators';
import type { CampusUserCardDTO } from '@/lib/types/api';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const params = await ctx.params;
  const authUser = await getAuthenticatedUser(req);
  if (!authUser) {
    return apiError('Sign in is required to view campus members', 401, 'UNAUTHORIZED');
  }

  const idCheck = idSchema.safeParse(params.id);
  if (!idCheck.success) {
    return apiError('Invalid user ID', 400, 'VALIDATION_ERROR');
  }

  const actor = await getMarketplaceActor(req);
  const institutionId = actor?.institutionId ?? 'tiet';

  const admin = createPrivilegedServerClient();
  const { data, error } = await admin
    .from('users')
    .select('id, institution_id, name, department, academic_year, is_verified, trust_score')
    .eq('id', idCheck.data)
    .eq('institution_id', institutionId)
    .maybeSingle();

  if (error) return apiError('Failed to fetch user', 500, 'INTERNAL_ERROR');
  if (!data) return apiError('User not found', 404, 'NOT_FOUND');

  const dto: CampusUserCardDTO = {
    id: data.id as string,
    institutionId: (data.institution_id as string) ?? 'tiet',
    name: data.name as string,
    department: data.department as string,
    academicYear: Number(data.academic_year),
    isVerified: Boolean(data.is_verified),
    trustScore: Number(data.trust_score),
  };

  return apiOk(dto);
}
