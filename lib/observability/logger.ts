import * as Sentry from '@sentry/nextjs';

const REDACTED_KEYS = new Set([
  'password',
  'token',
  'otp',
  'authorization',
  'phonenumber',
  'phone_number',
  'collegeid',
  'college_id',
  'pii_encryption_key',
  'service_role_key',
]);

function sanitizeFields(fields?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!fields) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (REDACTED_KEYS.has(k.toLowerCase())) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function logInfo(event: string, fields?: Record<string, unknown>) {
  console.info(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'info',
      event,
      ...sanitizeFields(fields),
    }),
  );
}

export function logWarn(event: string, fields?: Record<string, unknown>) {
  console.warn(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'warn',
      event,
      ...sanitizeFields(fields),
    }),
  );
}

export function logError(event: string, error: unknown, fields?: Record<string, unknown>) {
  const safeFields = sanitizeFields(fields);
  console.error(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'error',
      event,
      message: error instanceof Error ? error.message : String(error),
      ...safeFields,
    }),
  );

  if (process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN) {
    Sentry.captureException(error instanceof Error ? error : new Error(String(error)), {
      tags: { event },
      extra: safeFields,
    });
  }
}
