export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { createPrivilegedServerClient, getAuthenticatedUser, getMarketplaceActor } from '@/lib/supabase-server';
import { apiError, apiOk } from '@/lib/api-validators';
import type { AnalyticsSnapshotDTO } from '@/lib/types/api';

export async function GET(req: NextRequest) {
  const authUser = await getAuthenticatedUser(req);
  if (!authUser) {
    return apiError('Sign in is required to view platform analytics', 401, 'UNAUTHORIZED');
  }

  const actor = await getMarketplaceActor(req);
  const institutionId = actor?.institutionId ?? 'tiet';

  const admin = createPrivilegedServerClient();
  const { data, error } = await admin.rpc('get_platform_analytics', {
    p_institution_id: institutionId,
  });

  if (error || !data) {
    return apiError('Failed to fetch analytics data', 500, 'INTERNAL_ERROR');
  }

  return apiOk(data as AnalyticsSnapshotDTO, 200, {
    'Cache-Control': 'private, max-age=30',
  });
}
