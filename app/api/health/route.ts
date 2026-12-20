export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { createPrivilegedServerClient } from '@/lib/supabase-server';
import { isPiiEncryptionConfigured } from '@/lib/security/pii-crypto';
import { logError } from '@/lib/observability/logger';

export async function GET() {
  const checks = {
    supabaseEnv: Boolean(
      (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL) &&
        process.env.SUPABASE_SERVICE_ROLE_KEY,
    ),
    piiEncryptionKey: isPiiEncryptionConfigured(),
    database: false,
  };

  if (checks.supabaseEnv) {
    try {
      const admin = createPrivilegedServerClient();
      const { error } = await admin.from('colleges').select('id').limit(1);
      checks.database = !error;
      if (error) {
        logError('health_db_check_failed', error);
      }
    } catch (err) {
      logError('health_db_check_exception', err);
      checks.database = false;
    }
  }

  const healthy =
    checks.supabaseEnv &&
    checks.database &&
    (process.env.NODE_ENV !== 'production' || checks.piiEncryptionKey);

  return NextResponse.json(
    {
      status: healthy ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      checks,
    },
    {
      status: healthy ? 200 : 503,
      headers: { 'Cache-Control': 'no-store' },
    },
  );
}
