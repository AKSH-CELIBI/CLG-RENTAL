import type { NextRequest } from 'next/server';
import { createPrivilegedServerClient } from '@/lib/supabase-server';
import { getClientIpHash } from './rate-limit';

export type AuditAction =
  | 'OTP_REQUESTED'
  | 'OTP_VERIFIED'
  | 'OTP_FAILED'
  | 'PROFILE_SAVED'
  | 'REQUEST_CREATED'
  | 'ITEM_CREATED'
  | 'OFFER_CREATED'
  | 'OFFER_ACCEPTED'
  | 'RENTAL_CREATED'
  | 'CONTRACT_TRANSITION'
  | 'CSRF_BLOCKED'
  | 'RATE_LIMITED';

export interface AuditEventInput {
  actorAuthId?: string | null;
  actorMarketplaceId?: string | null;
  institutionId?: string | null;
  action: AuditAction;
  targetType: string;
  targetId?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
}

export async function recordAuditEvent(req: NextRequest, event: AuditEventInput): Promise<void> {
  try {
    const admin = createPrivilegedServerClient();
    await admin.from('audit_logs').insert({
      actor_auth_id: event.actorAuthId ?? null,
      actor_marketplace_id: event.actorMarketplaceId ?? null,
      institution_id: event.institutionId ?? null,
      action: event.action,
      target_type: event.targetType,
      target_id: event.targetId ?? null,
      ip_hash: getClientIpHash(req),
      user_agent: (req.headers.get('user-agent') || '').slice(0, 200),
      metadata: event.metadata ?? {},
    });
  } catch (err) {
    // Never mask primary action failure, but surface structured audit failure in server logs
    console.error('Audit log write failed:', err instanceof Error ? err.message : 'unknown');
  }
}
