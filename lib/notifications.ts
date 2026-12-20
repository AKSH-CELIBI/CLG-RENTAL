import { createPrivilegedServerClient } from '@/lib/supabase-server';
import type { NotificationDTO } from '@/lib/types/api';

export async function createNotification(input: {
  recipientAuthId: string | null | undefined;
  institutionId?: string;
  type: NotificationDTO['type'];
  title: string;
  body: string;
  link?: string;
}): Promise<void> {
  if (!input.recipientAuthId) return;
  try {
    const admin = createPrivilegedServerClient();
    await admin.from('notifications').insert({
      recipient_auth_id: input.recipientAuthId,
      institution_id: input.institutionId ?? 'tiet',
      type: input.type,
      title: input.title,
      body: input.body,
      link: input.link ?? '/rentals',
    });
  } catch (err) {
    console.error('Failed to insert notification:', err instanceof Error ? err.message : 'unknown');
  }
}
