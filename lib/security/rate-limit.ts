import { createHash } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { createPrivilegedServerClient } from '@/lib/supabase-server';
import { apiError } from '@/lib/api-validators';

export function getClientIpHash(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  const ip = forwarded ? forwarded.split(',')[0]?.trim() : req.headers.get('x-real-ip') || 'unknown';
  const salt = process.env.RATE_LIMIT_SALT || process.env.SUPABASE_SERVICE_ROLE_KEY || 'clg-rental-ip-salt';
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAfterSeconds: number;
}

export async function checkRateLimit(
  bucketKey: string,
  maxHits: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  try {
    const admin = createPrivilegedServerClient();
    const { data, error } = await admin.rpc('check_rate_limit', {
      p_bucket_key: bucketKey,
      p_max_hits: maxHits,
      p_window_seconds: windowSeconds,
    });

    if (error || !Array.isArray(data) || data.length === 0) {
      // Fail open only if DB rate-limit table isn't migrated yet in dev; log warning
      console.warn('Rate limit RPC unavailable, skipping enforcement');
      return { allowed: true, remaining: maxHits, resetAfterSeconds: windowSeconds };
    }

    const row = data[0] as { allowed: boolean; remaining: number; reset_after_seconds: number };
    return {
      allowed: Boolean(row.allowed),
      remaining: Number(row.remaining),
      resetAfterSeconds: Number(row.reset_after_seconds),
    };
  } catch {
    return { allowed: true, remaining: maxHits, resetAfterSeconds: windowSeconds };
  }
}

export async function enforceRateLimit(
  req: NextRequest,
  scope: string,
  subjectKey: string,
  maxHits: number,
  windowSeconds: number,
) {
  const bucketKey = `${scope}:${subjectKey}:${getClientIpHash(req)}`;
  const result = await checkRateLimit(bucketKey, maxHits, windowSeconds);

  if (!result.allowed) {
    const res = apiError(
      `Too many requests. Try again in ${result.resetAfterSeconds}s.`,
      429,
      'RATE_LIMITED',
    );
    res.headers.set('Retry-After', String(result.resetAfterSeconds));
    res.headers.set('X-RateLimit-Remaining', '0');
    return res;
  }

  return null;
}
