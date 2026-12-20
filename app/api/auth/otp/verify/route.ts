export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { createPrivilegedServerClient, createServerClient } from '@/lib/supabase-server';
import { apiError, apiOk, parseJsonBody, verifyOtpSchema, verifySameOrigin } from '@/lib/api-validators';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { recordAuditEvent } from '@/lib/security/audit';

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    await recordAuditEvent(req, { action: 'CSRF_BLOCKED', targetType: 'auth_otp' });
    return apiError('Invalid request origin', 403, 'CSRF_FORBIDDEN');
  }

  const ipLimited = await enforceRateLimit(req, 'otp_verify_ip', 'global', 10, 900);
  if (ipLimited) return ipLimited;

  const parsed = await parseJsonBody(req, verifyOtpSchema);
  if (!parsed.ok) return parsed.response;

  const { email, token } = parsed.data;
  const emailLimited = await enforceRateLimit(req, 'otp_verify_email', email, 8, 900);
  if (emailLimited) return emailLimited;

  const admin = createPrivilegedServerClient();
  const { data: colleges } = await admin.rpc('resolve_college_for_email', { p_email: email });
  if (!Array.isArray(colleges) || colleges.length === 0) {
    return apiError('Institutional email domain is not allowed', 403, 'DOMAIN_NOT_ALLOWED');
  }

  const college = colleges[0] as { id: string; name: string };
  const ssrClient = await createServerClient();

  const { data, error } = await ssrClient.auth.verifyOtp({
    email,
    token,
    type: 'email',
  });

  if (error || !data.user) {
    await recordAuditEvent(req, {
      institutionId: college.id,
      action: 'OTP_FAILED',
      targetType: 'auth_otp',
      metadata: { domain: email.split('@')[1] || '' },
    });
    return apiError('Invalid or expired verification code', 401, 'OTP_INVALID');
  }

  const { data: verified } = await admin.rpc('sync_verified_email_status', {
    p_user_id: data.user.id,
  });

  await recordAuditEvent(req, {
    actorAuthId: data.user.id,
    institutionId: college.id,
    action: 'OTP_VERIFIED',
    targetType: 'auth_user',
    targetId: data.user.id,
    metadata: { verified: Boolean(verified) },
  });

  return apiOk({
    verified: true,
    userId: data.user.id,
    email: data.user.email ?? email,
  });
}
