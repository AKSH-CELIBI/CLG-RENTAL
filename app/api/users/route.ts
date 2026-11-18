export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase-server';
import { apiError } from '@/lib/api-validators';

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

export async function GET() {
  const supabase = createServerClient();
  const { data, error } = await supabase.from('users').select('*');
  if (error) return apiError('Failed to fetch users', 500);
  return NextResponse.json((data as Record<string, unknown>[]).map(mapUser));
}
