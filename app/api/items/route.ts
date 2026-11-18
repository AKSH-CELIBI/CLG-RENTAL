export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createPrivilegedServerClient, getAuthenticatedUser } from '@/lib/supabase-server';
import { apiError, isCategory, isNumber, isString } from '@/lib/api-validators';

function mapItem(row: Record<string, unknown>, publicOwnerId?: string) {
  return {
    id: row.id,
    ownerId: publicOwnerId ?? '',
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
  const supabase = createPrivilegedServerClient();
  let query = supabase.from('items').select('id, owner_id, title, category, daily_rate, security_deposit, replacement_cost, is_rent_to_own_available, current_state, created_at');

  const category = req.nextUrl.searchParams.get('category');
  if (category) {
    if (!isCategory(category)) return apiError('Invalid category', 400);
    query = query.eq('category', category);
  }

  const { data, error } = await query.order('created_at', { ascending: false });
  if (error) return apiError('Failed to fetch items', 500);
  const rows = (data || []) as Record<string, unknown>[];
  const ownerIds = [...new Set(rows.map((row) => String(row.owner_id)))];
  const { data: owners, error: ownerError } = await supabase.from('users').select('id, public_id').in('id', ownerIds);
  if (ownerError) return apiError('Failed to resolve item owners', 500);
  const publicIds = new Map((owners || []).map((owner) => [String(owner.id), String(owner.public_id)]));
  return NextResponse.json(rows.map((row) => mapItem(row, publicIds.get(String(row.owner_id)))), {
    headers: { 'Cache-Control': 'public, s-maxage=15, stale-while-revalidate=60' },
  });
}

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) return apiError('Sign in is required to list an item', 401);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return apiError('Invalid JSON body', 400);
  }

  if (!isString(body.title) || body.title.trim().length > 200) return apiError('title is required (max 200 characters)', 400);
  if (!isCategory(body.category)) return apiError('Invalid category', 400);
  for (const field of ['dailyRate', 'securityDeposit', 'replacementCost'] as const) {
    const value = body[field];
    if (!isNumber(value) || value < 0) return apiError(`${field} must be a non-negative number`, 400);
  }
  if (body.isRentToOwnAvailable !== undefined && typeof body.isRentToOwnAvailable !== 'boolean') {
    return apiError('isRentToOwnAvailable must be a boolean', 400);
  }

  const db = createPrivilegedServerClient();
  const { data: profile, error: profileError } = await db
    .from('student_profiles')
    .select('roll_number')
    .eq('user_id', user.id)
    .maybeSingle();
  if (profileError) return apiError('Failed to verify student profile', 500);
  if (!profile?.roll_number) return apiError('Complete your student profile before listing an item', 422);

  const { data, error } = await db
    .from('items')
    .insert({
      id: crypto.randomUUID(),
      owner_id: profile.roll_number,
      title: body.title.trim(),
      category: body.category,
      daily_rate: body.dailyRate,
      security_deposit: body.securityDeposit,
      replacement_cost: body.replacementCost,
      is_rent_to_own_available: body.isRentToOwnAvailable ?? false,
      current_state: 'AVAILABLE',
    })
    .select('id, owner_id, title, category, daily_rate, security_deposit, replacement_cost, is_rent_to_own_available, current_state')
    .single();
  if (error || !data) return apiError('Could not list item', 500);
  return NextResponse.json(mapItem(data as Record<string, unknown>, user.id), { status: 201 });
}
