export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createPrivilegedServerClient, getAuthenticatedUser } from '@/lib/supabase-server';
import { apiError, isString, isCategory, isUrgency, isNumber } from '@/lib/api-validators';

function mapRequest(row: Record<string, unknown>, publicRequesterId?: string) {
  return {
    id: row.id,
    requesterId: publicRequesterId ?? '',
    title: row.title,
    category: row.category,
    description: row.description,
    durationDays: row.duration_days,
    maxBudgetPerDay: Number(row.max_budget_per_day),
    urgency: row.urgency,
    createdAt: row.created_at,
    offersCount: row.offers_count,
  };
}

export async function GET() {
  const supabase = createPrivilegedServerClient();
  const { data, error } = await supabase
    .from('requests')
    .select('id, requester_id, title, category, description, duration_days, max_budget_per_day, urgency, created_at, offers_count')
    .order('created_at', { ascending: false });
  if (error) return apiError('Failed to fetch requests', 500);

  const rows = (data || []) as Record<string, unknown>[];
  const requesterIds = [...new Set(rows.map((row) => String(row.requester_id)))];
  const { data: users, error: usersError } = await supabase
    .from('users')
    .select('id, public_id')
    .in('id', requesterIds);
  if (usersError) return apiError('Failed to resolve request owners', 500);

  const publicIds = new Map((users || []).map((user) => [String(user.id), String(user.public_id)]));
  return NextResponse.json(
    rows.map((row) => mapRequest(row, publicIds.get(String(row.requester_id)))),
    { headers: { 'Cache-Control': 'public, s-maxage=15, stale-while-revalidate=60' } },
  );
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return apiError('Invalid JSON body', 400);
  }

  const user = await getAuthenticatedUser(req);
  if (!user) return apiError('Sign in is required to post a request', 401);

  if (!isString(body.idempotencyKey) || body.idempotencyKey.length < 16 || body.idempotencyKey.length > 100)
    return apiError('Invalid request key', 400);
  if (!isString(body.title) || body.title.trim().length === 0 || body.title.length > 200)
    return apiError('title is required (max 200 chars)', 400);
  if (!isCategory(body.category)) return apiError('Invalid category', 400);
  const description: string = typeof body.description === 'string' ? body.description.slice(0, 2000) : '';
  if (!isNumber(body.durationDays) || body.durationDays < 1 || body.durationDays > 365)
    return apiError('durationDays must be between 1 and 365', 400);
  if (!isNumber(body.maxBudgetPerDay) || body.maxBudgetPerDay < 0)
    return apiError('maxBudgetPerDay must be a non-negative number', 400);
  if (!isUrgency(body.urgency)) return apiError('Invalid urgency', 400);

  const supabase = createPrivilegedServerClient();
  const { data: profile, error: profileError } = await supabase
    .from('student_profiles')
    .select('roll_number')
    .eq('user_id', user.id)
    .maybeSingle();
  if (profileError) return apiError('Failed to load student profile', 500);
  if (!profile) return apiError('Complete your student profile before posting', 422);

  const id = `r${crypto.randomUUID()}`;
  const newRequest = {
    id,
    requester_id: profile.roll_number,
    idempotency_key: body.idempotencyKey,
    title: body.title.trim(),
    category: body.category,
    description,
    duration_days: body.durationDays,
    max_budget_per_day: body.maxBudgetPerDay,
    urgency: body.urgency,
    created_at: new Date().toISOString(),
    offers_count: 0,
  };

  const { data, error } = await supabase.from('requests').insert(newRequest).select().maybeSingle();
  if (error) {
    if (error.code === '23505') {
      const { data: existing } = await supabase
        .from('requests')
        .select('*')
        .eq('idempotency_key', body.idempotencyKey)
        .maybeSingle();
      if (existing && existing.requester_id === profile.roll_number) return NextResponse.json(mapRequest(existing, user.id));
      return apiError('This request key is already in use', 409);
    }
    return apiError('Failed to create request', 500);
  }
  if (!data) return apiError('Failed to create request', 500);
  return NextResponse.json(mapRequest(data as Record<string, unknown>, user.id), { status: 201 });
}
