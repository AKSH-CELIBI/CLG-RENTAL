export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { createPrivilegedServerClient } from '@/lib/supabase-server';
import { apiError } from '@/lib/api-validators';

// The public marketplace only needs display and trust fields. Never return
// email addresses or campus ID values from this endpoint.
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

export async function GET() {
  const supabase = createPrivilegedServerClient();
  const { data, error } = await supabase
    .from('users')
    .select('public_id, name, department, academic_year, is_verified, trust_score')
    .order('name')
    ;
  if (error) return apiError('Failed to fetch users', 500);
  return NextResponse.json((data as Record<string, unknown>[]).map(mapPublicUser), {
    headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' },
  });
}
