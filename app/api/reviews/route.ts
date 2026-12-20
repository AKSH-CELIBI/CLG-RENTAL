export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { createPrivilegedServerClient, getAuthenticatedUser } from '@/lib/supabase-server';
import {
  apiError,
  apiOk,
  mapPostgresError,
  parseJsonBody,
  submitReviewSchema,
  verifySameOrigin,
} from '@/lib/api-validators';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { createNotification } from '@/lib/notifications';
import type { ReviewDTO } from '@/lib/types/api';

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) return apiError('Invalid request origin', 403, 'CSRF_FORBIDDEN');

  const authUser = await getAuthenticatedUser(req);
  if (!authUser) return apiError('Sign in is required', 401, 'UNAUTHORIZED');

  const limited = await enforceRateLimit(req, 'review_submit', authUser.id, 15, 600);
  if (limited) return limited;

  const parsed = await parseJsonBody(req, submitReviewSchema);
  if (!parsed.ok) return parsed.response;

  const admin = createPrivilegedServerClient();
  const { data, error } = await admin.rpc('submit_contract_review', {
    p_contract_id: parsed.data.contractId,
    p_reviewer_auth_id: authUser.id,
    p_rating: parsed.data.rating,
    p_comment: parsed.data.comment,
  });

  if (error) return mapPostgresError(error, 'Could not submit review');
  if (!data) return apiError('Could not submit review', 500, 'INTERNAL_ERROR');

  const row = data as Record<string, unknown>;
  const { data: reviewee } = await admin
    .from('users')
    .select('auth_user_id, institution_id')
    .eq('id', row.reviewee_id as string)
    .maybeSingle();

  await createNotification({
    recipientAuthId: reviewee?.auth_user_id,
    institutionId: reviewee?.institution_id ?? 'tiet',
    type: 'REVIEW_RECEIVED',
    title: `You received a ${parsed.data.rating}/5 star review`,
    body: parsed.data.comment ? parsed.data.comment.slice(0, 120) : 'Your trust score has been updated.',
    link: '/rentals',
  });

  const dto: ReviewDTO = {
    id: row.id as string,
    contractId: row.contract_id as string,
    reviewerId: row.reviewer_id as string,
    revieweeId: row.reviewee_id as string,
    rating: Number(row.rating),
    comment: (row.comment as string) ?? '',
    createdAt: row.created_at as string,
  };

  return apiOk(dto, 201);
}
