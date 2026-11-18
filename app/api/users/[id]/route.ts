export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { createPrivilegedServerClient } from '@/lib/supabase-server';
import { apiError, sanitizeId } from '@/lib/api-validators';

function mapPublicUser(row: Record<string, unknown>) {
  return {
    id: row.public_id,
    name: row.name,
    email: '',
    collegeId: '',
    department: row.department,
    academicYear: row.academic_year,
    isVerified: row.is_verified,
    trustScore: row.trust_score,
  };
}

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const supabase = createPrivilegedServerClient();
  const safeId = sanitizeId(params.id);
  if (!safeId) return apiError('Invalid user id', 400);
  const { data, error } = await supabase
    .from('users')
    .select('public_id, name, department, academic_year, is_verified, trust_score')
    .eq('public_id', safeId)
    .maybeSingle();
  if (error) return apiError('Failed to fetch user', 500);
  if (!data) return apiError('User not found', 404);
  return NextResponse.json(mapPublicUser(data as Record<string, unknown>));
}
