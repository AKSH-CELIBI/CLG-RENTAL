export const dynamic = 'force-dynamic';

import { timingSafeEqual } from 'node:crypto';
import { NextRequest } from 'next/server';
import { apiError, apiOk } from '@/lib/api-validators';
import { isPaymentsEnabled } from '@/lib/payments/feature-flag';
import { reconcilePendingOrders } from '@/lib/payments/service';

function isAuthorizedCron(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  const authHeader = req.headers.get('authorization');
  if (!secret || !authHeader?.startsWith('Bearer ')) return false;
  const token = authHeader.slice('Bearer '.length).trim();
  const a = Buffer.from(secret, 'utf8');
  const b = Buffer.from(token, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

async function handleReconcile(req: NextRequest) {
  if (!isPaymentsEnabled()) {
    return apiError('Platform payments are disabled', 503, 'PAYMENTS_DISABLED');
  }

  if (!isAuthorizedCron(req)) {
    return apiError('Unauthorized reconciliation trigger', 401, 'UNAUTHORIZED');
  }

  const summary = await reconcilePendingOrders();
  return apiOk(summary);
}

export async function GET(req: NextRequest) {
  return handleReconcile(req);
}

export async function POST(req: NextRequest) {
  return handleReconcile(req);
}
