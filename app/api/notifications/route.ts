export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { createPrivilegedServerClient, getAuthenticatedUser } from '@/lib/supabase-server';
import { apiError, apiOk, markNotificationsReadSchema, parseJsonBody, verifySameOrigin } from '@/lib/api-validators';
import type { NotificationDTO } from '@/lib/types/api';

function mapNotification(row: Record<string, unknown>): NotificationDTO {
  return {
    id: row.id as string,
    type: row.type as NotificationDTO['type'],
    title: row.title as string,
    body: row.body as string,
    link: row.link as string,
    isRead: Boolean(row.is_read),
    createdAt: row.created_at as string,
  };
}

export async function GET(req: NextRequest) {
  const authUser = await getAuthenticatedUser(req);
  if (!authUser) return apiError('Sign in is required', 401, 'UNAUTHORIZED');

  const admin = createPrivilegedServerClient();
  const { data, error } = await admin
    .from('notifications')
    .select('*')
    .eq('recipient_auth_id', authUser.id)
    .order('created_at', { ascending: false })
    .limit(20);

  if (error) return apiError('Failed to fetch notifications', 500, 'INTERNAL_ERROR');

  const items = (data ?? []).map((r) => mapNotification(r as Record<string, unknown>));
  const unreadCount = items.filter((n) => !n.isRead).length;

  return apiOk({ items, unreadCount });
}

export async function PATCH(req: NextRequest) {
  if (!verifySameOrigin(req)) return apiError('Invalid request origin', 403, 'CSRF_FORBIDDEN');

  const authUser = await getAuthenticatedUser(req);
  if (!authUser) return apiError('Sign in is required', 401, 'UNAUTHORIZED');

  const parsed = await parseJsonBody(req, markNotificationsReadSchema);
  if (!parsed.ok) return parsed.response;

  const admin = createPrivilegedServerClient();
  let query = admin
    .from('notifications')
    .update({ is_read: true })
    .eq('recipient_auth_id', authUser.id);

  if (parsed.data.notificationId) {
    query = query.eq('id', parsed.data.notificationId);
  } else {
    query = query.eq('is_read', false);
  }

  const { error } = await query;
  if (error) return apiError('Failed to update notifications', 500, 'INTERNAL_ERROR');

  return apiOk({ updated: true });
}
