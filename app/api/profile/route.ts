export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import {
  createPrivilegedServerClient,
  createUserScopedClient,
  getAuthenticatedUser,
  getMarketplaceActor,
} from '@/lib/supabase-server';
import {
  apiError,
  apiOk,
  mapPostgresError,
  parseJsonBody,
  saveProfileSchema,
  verifySameOrigin,
} from '@/lib/api-validators';
import {
  decryptPii,
  encryptPii,
  extractPhoneLast4,
  hmacIdentifier,
  isPiiEncryptionConfigured,
} from '@/lib/security/pii-crypto';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { recordAuditEvent } from '@/lib/security/audit';
import type { StudentProfileDTO } from '@/lib/types/api';

function decryptField(
  encrypted: unknown,
  fallbackPlain: unknown,
  aadContext: string,
): string {
  if (typeof encrypted === 'string' && encrypted.startsWith('enc:v1:') && isPiiEncryptionConfigured()) {
    try {
      return decryptPii(encrypted, aadContext);
    } catch {
      return typeof fallbackPlain === 'string' ? fallbackPlain : '';
    }
  }
  return typeof fallbackPlain === 'string' ? fallbackPlain : '';
}

function mapProfile(
  row: Record<string, unknown>,
  userId: string,
  marketplaceUserId: string | null,
  role: 'STUDENT' | 'ADMIN' = 'STUDENT',
): StudentProfileDTO {
  return {
    rollNumber: row.roll_number as string,
    collegeId: decryptField(row.college_id_encrypted, row.college_id, `student_profiles:${userId}:college_id`),
    institutionId: (row.institution_id as string) ?? 'tiet',
    phoneNumber: decryptField(row.phone_encrypted, row.phone_number, `student_profiles:${userId}:phone`),
    hostelName: row.hostel_name as string,
    fullName: row.full_name as string,
    department: (row.department as string) ?? 'General',
    academicYear: Number(row.academic_year ?? 1),
    email: row.email as string,
    isVerified: Boolean(row.is_verified),
    role,
    marketplaceUserId,
  };
}

export async function GET(req: NextRequest) {
  const authUser = await getAuthenticatedUser(req);
  if (!authUser) {
    return apiError('Sign in is required', 401, 'UNAUTHORIZED');
  }

  const admin = createPrivilegedServerClient();
  const [profileRes, actor] = await Promise.all([
    admin.from('student_profiles').select('*').eq('user_id', authUser.id).maybeSingle(),
    getMarketplaceActor(req),
  ]);

  if (profileRes.error) {
    return apiError('Failed to fetch student profile', 500, 'INTERNAL_ERROR');
  }

  if (!profileRes.data) {
    return apiOk({ profile: null });
  }

  return apiOk({
    profile: mapProfile(
      profileRes.data as Record<string, unknown>,
      authUser.id,
      actor?.marketplaceUserId ?? null,
      actor?.role ?? 'STUDENT',
    ),
  });
}

export async function PUT(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    await recordAuditEvent(req, { action: 'CSRF_BLOCKED', targetType: 'student_profile' });
    return apiError('Invalid request origin', 403, 'CSRF_FORBIDDEN');
  }

  const authUser = await getAuthenticatedUser(req);
  if (!authUser) {
    return apiError('Sign in is required', 401, 'UNAUTHORIZED');
  }

  const limited = await enforceRateLimit(req, 'profile_write', authUser.id, 10, 900);
  if (limited) return limited;

  const parsed = await parseJsonBody(req, saveProfileSchema);
  if (!parsed.ok) return parsed.response;

  if (!isPiiEncryptionConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      return apiError('Server PII encryption key is not configured', 500, 'MISCONFIGURED');
    }
  }

  const { rollNumber, collegeId, phoneNumber, hostelName, fullName, department, academicYear } = parsed.data;
  const last4 = extractPhoneLast4(phoneNumber);
  const maskedPhone = `••••••${last4}`;

  let phoneEncrypted: string | null = null;
  let collegeIdEncrypted: string | null = null;
  let collegeIdHmac: string | null = null;
  let storedPhone = phoneNumber;
  let storedCollegeId = collegeId;

  if (isPiiEncryptionConfigured()) {
    phoneEncrypted = encryptPii(phoneNumber, `student_profiles:${authUser.id}:phone`);
    collegeIdEncrypted = encryptPii(collegeId, `student_profiles:${authUser.id}:college_id`);
    collegeIdHmac = hmacIdentifier(collegeId, 'college_id');
    storedPhone = maskedPhone;
    storedCollegeId = 'REDACTED';
  }

  const userClient = await createUserScopedClient(req);
  const { data, error } = await userClient.rpc('save_student_profile', {
    p_roll_number: rollNumber,
    p_college_id: storedCollegeId,
    p_phone_number: storedPhone,
    p_hostel_name: hostelName,
    p_full_name: fullName,
    p_department: department,
    p_academic_year: academicYear,
    p_phone_encrypted: phoneEncrypted,
    p_phone_last4: last4,
    p_college_id_encrypted: collegeIdEncrypted,
    p_college_id_hmac: collegeIdHmac,
  });

  if (error) {
    return mapPostgresError(error, 'Could not save student profile');
  }
  if (!data) {
    return apiError('Could not save student profile', 500, 'INTERNAL_ERROR');
  }

  const actor = await getMarketplaceActor(req);
  await recordAuditEvent(req, {
    actorAuthId: authUser.id,
    actorMarketplaceId: actor?.marketplaceUserId ?? null,
    institutionId: actor?.institutionId ?? 'tiet',
    action: 'PROFILE_SAVED',
    targetType: 'student_profile',
    targetId: rollNumber.toUpperCase(),
    metadata: { encrypted: isPiiEncryptionConfigured() },
  });

  return apiOk({
    profile: mapProfile(
      data as Record<string, unknown>,
      authUser.id,
      actor?.marketplaceUserId ?? null,
      actor?.role ?? 'STUDENT',
    ),
  });
}
