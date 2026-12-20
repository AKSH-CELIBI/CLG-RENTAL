export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { createPrivilegedServerClient, createServerClient } from '@/lib/supabase-server';
import { apiError, apiOk, parseJsonBody, sendOtpSchema, verifySameOrigin } from '@/lib/api-validators';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { recordAuditEvent } from '@/lib/security/audit';

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    await recordAuditEvent(req, { action: 'CSRF_BLOCKED', targetType: 'auth_otp' });
    return apiError('Invalid request origin', 403, 'CSRF_FORBIDDEN');
  }

  const ipLimited = await enforceRateLimit(req, 'otp_send_ip', 'global', 5, 900);
  if (ipLimited) {
    await recordAuditEvent(req, { action: 'RATE_LIMITED', targetType: 'auth_otp' });
    return ipLimited;
  }

  const parsed = await parseJsonBody(req, sendOtpSchema);
  if (!parsed.ok) return parsed.response;

  const { email } = parsed.data;
  const emailLimited = await enforceRateLimit(req, 'otp_send_email', email, 3, 900);
  if (emailLimited) return emailLimited;

  const admin = createPrivilegedServerClient();
  const { data: colleges, error: collegeErr } = await admin.rpc('resolve_college_for_email', {
    p_email: email,
  });

  if (collegeErr) {
    return apiError('Could not verify institutional email domain', 500, 'INTERNAL_ERROR');
  }
  if (!Array.isArray(colleges) || colleges.length === 0) {
    return apiError(
      'Only active campus email domains (such as @thapar.edu) are permitted.',
      403,
      'DOMAIN_NOT_ALLOWED',
    );
  }

  const college = colleges[0] as { id: string; slug: string; name: string };
  const ssrClient = await createServerClient();
  const { error: otpError } = await ssrClient.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true },
  });

  if (otpError) {
    return apiError(otpError.message || 'Could not send OTP code', 400, 'OTP_SEND_FAILED');
  }

  await recordAuditEvent(req, {
    institutionId: college.id,
    action: 'OTP_REQUESTED',
    targetType: 'auth_otp',
    metadata: { domain: email.split('@')[1] || '' },
  });

  return apiOk({
    sent: true,
    collegeName: college.name,
    message: 'A 6-digit verification code has been sent to your institutional email.',
  });
}
