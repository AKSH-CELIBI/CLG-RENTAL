export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { createPrivilegedServerClient } from '@/lib/supabase-server';
import { apiError } from '@/lib/api-validators';

export async function GET() {
  const supabase = createPrivilegedServerClient();
  const { data, error } = await supabase.rpc('get_marketplace_analytics');
  if (error || !data) return apiError('Failed to fetch analytics data', 500);
  return NextResponse.json(data, { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } });
}
