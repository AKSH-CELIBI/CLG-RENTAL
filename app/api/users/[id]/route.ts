export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase-server';
import { apiError, sanitizeId } from '@/lib/api-validators';

function mapUser(row: Record<string, unknown>) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    collegeId: row.college_id,
    department: row.department,
    academicYear: row.academic_year,
    isVerified: row.is_verified,
    trustScore: row.trust_score,
  };
}

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const supabase = createServerClient();
  const safeId = sanitizeId(params.id);
  const { data, error } = await supabase.from('users').select('*').eq('id', safeId).maybeSingle();
  if (error) return apiError('Failed to fetch user', 500);
  if (!data) return apiError('User not found', 404);
  return NextResponse.json(mapUser(data as Record<string, unknown>));
}
