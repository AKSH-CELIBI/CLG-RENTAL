export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createPrivilegedServerClient, createServerClient, getAuthenticatedUser } from '@/lib/supabase-server';
import { apiError, isString, isISODate, sanitizeId } from '@/lib/api-validators';

function mapContract(row: Record<string, unknown>) {
  return {
    id: row.id,
    itemId: row.item_id,
    borrowerId: row.borrower_id,
    ownerId: row.owner_id,
    startDate: row.start_date,
    endDate: row.end_date,
    agreedDailyRate: Number(row.agreed_daily_rate),
    depositAmount: Number(row.deposit_amount),
    state: row.state,
    eSignatureHash: row.e_signature_hash || '',
  };
}

async function getStudentRollNumber(req: NextRequest): Promise<string | null> {
  const user = await getAuthenticatedUser(req);
  if (!user) return null;
  const db = createPrivilegedServerClient();
  const { data, error } = await db.from('student_profiles').select('roll_number').eq('user_id', user.id).maybeSingle();
  if (error || !data?.roll_number) return null;
  return data.roll_number;
}

export async function GET(req: NextRequest) {
  const rollNumber = await getStudentRollNumber(req);
  if (!rollNumber) return apiError('Sign in with a completed student profile to view rentals', 401);

  const supabase = createServerClient();
  const [borrower, owner] = await Promise.all([
    supabase.from('contracts').select('*').eq('borrower_id', rollNumber).order('start_date', { ascending: false }),
    supabase.from('contracts').select('*').eq('owner_id', rollNumber).order('start_date', { ascending: false }),
  ]);
  if (borrower.error || owner.error) return apiError('Failed to fetch contracts', 500);
  const byId = new Map<string, Record<string, unknown>>();
  for (const row of [...(borrower.data || []), ...(owner.data || [])]) byId.set(String(row.id), row as Record<string, unknown>);
  return NextResponse.json([...byId.values()].map(mapContract));
}

export async function POST(req: NextRequest) {
  const borrowerId = await getStudentRollNumber(req);
  if (!borrowerId) return apiError('Sign in with a completed student profile to request a rental', 401);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return apiError('Invalid JSON body', 400);
  }

  if (!isString(body.itemId)) return apiError('itemId is required', 400);
  if (!isString(body.startDate) || !isISODate(body.startDate))
    return apiError('startDate must be a valid ISO date (YYYY-MM-DD)', 400);
  if (!isString(body.endDate) || !isISODate(body.endDate))
    return apiError('endDate must be a valid ISO date (YYYY-MM-DD)', 400);
  if (new Date(body.endDate) <= new Date(body.startDate))
    return apiError('endDate must be after startDate', 400);

  const itemId = sanitizeId(body.itemId);
  if (!itemId) return apiError('Invalid itemId', 400);

  const supabase = createPrivilegedServerClient();
  const { data: itemData, error: itemError } = await supabase
    .from('items')
    .select('id, owner_id, current_state')
    .eq('id', itemId)
    .maybeSingle();
  if (itemError) return apiError('Failed to fetch item', 500);
  if (!itemData) return apiError('Item not found', 404);\n  if (itemData.owner_id === borrowerId) return apiError('You cannot rent your own item', 409);
  if (itemData.current_state !== 'AVAILABLE' && itemData.current_state !== 'AVAILABLE_AGAIN') {
    return apiError('Item is not open for new requests', 409);
  }

  const { data: contractData, error: contractError } = await supabase.rpc('create_rental_request', {
    p_item_id: itemId,
    p_borrower_id: borrowerId,
    p_start_date: body.startDate,
    p_end_date: body.endDate,
  });
  if (contractError || !contractData) return apiError('Item is no longer available', 409);

  return NextResponse.json(mapContract(contractData as Record<string, unknown>), { status: 201 });
}
