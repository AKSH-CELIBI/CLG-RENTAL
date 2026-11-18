export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase-server';
import { apiError, isCategory } from '@/lib/api-validators';

function mapItem(row: Record<string, unknown>) {
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    category: row.category,
    dailyRate: Number(row.daily_rate),
    securityDeposit: Number(row.security_deposit),
    replacementCost: Number(row.replacement_cost),
    isRentToOwnAvailable: row.is_rent_to_own_available,
    currentState: row.current_state,
  };
}

export async function GET(req: NextRequest) {
  const supabase = createServerClient();
  let query = supabase.from('items').select('*');

  const category = req.nextUrl.searchParams.get('category');
  if (category) {
    if (!isCategory(category)) return apiError('Invalid category', 400);
    query = query.eq('category', category);
  }

  const { data, error } = await query;
  if (error) return apiError('Failed to fetch items', 500);
  return NextResponse.json((data as Record<string, unknown>[]).map(mapItem));
}
