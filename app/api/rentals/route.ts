export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createPrivilegedServerClient, getAuthenticatedUser } from '@/lib/supabase-server';
import { apiError, isString, isISODate, sanitizeId } from '@/lib/api-validators';

type StudentIdentity = { rollNumber: string; publicId: string };

function mapContract(row: Record<string, unknown>, publicBorrowerId: string, publicOwnerId: string) {
  return {
    id: row.id,
    itemId: row.item_id,
    borrowerId: publicBorrowerId,
    ownerId: publicOwnerId,
    startDate: row.start_date,
    endDate: row.end_date,
    agreedDailyRate: Number(row.agreed_daily_rate),
    depositAmount: Number(row.deposit_amount),
    state: row.state,
    eSignatureHash: row.e_signature_hash || '',
  };
}

async function getStudentIdentity(req: NextRequest): Promise<StudentIdentity | null> {
  const user = await getAuthenticatedUser(req);
  if (!user) return null;
  const db = createPrivilegedServerClient();
  const { data, error } = await db.from('student_profiles').select('roll_number').eq('user_id', user.id).maybeSingle();
  if (error || !data?.roll_number) return null;
  return { rollNumber: data.roll_number, publicId: user.id };
}

async function mapContracts(db: ReturnType<typeof createPrivilegedServerClient>, rows: Record<string, unknown>[], own: StudentIdentity) {
  const ids = [...new Set(rows.flatMap((row) => [String(row.borrower_id), String(row.owner_id)]))];
  const { data: users, error } = await db.from('users').select('id, public_id').in('id', ids);
  if (error) throw error;
  const publicIds = new Map((users || []).map((user) => [String(user.id), String(user.public_id)]));
  publicIds.set(own.rollNumber, own.publicId);
  return rows.map((row) => mapContract(row, publicIds.get(String(row.borrower_id)) ?? '', publicIds.get(String(row.owner_id)) ?? ''));
}

export async function GET(req: NextRequest) {
  const own = await getStudentIdentity(req);
  if (!own) return apiError('Sign in with a completed student profile to view rentals', 401);

  const db = createPrivilegedServerClient();
  const [borrower, owner] = await Promise.all([
    db.from('contracts').select('*').eq('borrower_id', own.rollNumber).order('start_date', { ascending: false }),
    db.from('contracts').select('*').eq('owner_id', own.rollNumber).order('start_date', { ascending: false }),
  ]);
  if (borrower.error || owner.error) return apiError('Failed to fetch contracts', 500);
  const byId = new Map<string, Record<string, unknown>>();
  for (const row of [...(borrower.data || []), ...(owner.data || [])]) byId.set(String(row.id), row as Record<string, unknown>);
  try {
    return NextResponse.json(await mapContracts(db, [...byId.values()], own), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return apiError('Failed to resolve rental participants', 500);
  }
}

export async function POST(req: NextRequest) {
  const own = await getStudentIdentity(req);
  if (!own) return apiError('Sign in with a completed student profile to request a rental', 401);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return apiError('Invalid JSON body', 400);
  }
  if (!isString(body.itemId)) return apiError('itemId is required', 400);
  if (!isString(body.startDate) || !isISODate(body.startDate)) return apiError('startDate must be a valid ISO date (YYYY-MM-DD)', 400);
  if (!isString(body.endDate) || !isISODate(body.endDate)) return apiError('endDate must be a valid ISO date (YYYY-MM-DD)', 400);
  if (new Date(body.endDate) <= new Date(body.startDate)) return apiError('endDate must be after startDate', 400);

  const itemId = sanitizeId(body.itemId);
  if (!itemId) return apiError('Invalid itemId', 400);
  const db = createPrivilegedServerClient();
  const { data: item, error: itemError } = await db
    .from('items')
    .select('id, owner_id, current_state')
    .eq('id', itemId)
    .maybeSingle();
  if (itemError) return apiError('Failed to fetch item', 500);
  if (!item) return apiError('Item not found', 404);
  if (item.owner_id === own.rollNumber) return apiError('You cannot rent your own item', 409);
  if (item.current_state !== 'AVAILABLE' && item.current_state !== 'AVAILABLE_AGAIN') return apiError('Item is not open for new requests', 409);

  const [{ data: contract, error: contractError }, { data: owner, error: ownerError }] = await Promise.all([
    db.rpc('create_rental_request', {
      p_item_id: itemId,
      p_borrower_id: own.rollNumber,
      p_start_date: body.startDate,
      p_end_date: body.endDate,
    }),
    db.from('users').select('public_id').eq('id', item.owner_id).maybeSingle(),
  ]);
  if (ownerError) return apiError('Failed to resolve item owner', 500);
  if (contractError || !contract) return apiError('Item is no longer available', 409);
  if (!owner?.public_id) return apiError('Item owner profile is unavailable', 500);

  return NextResponse.json(mapContract(contract as Record<string, unknown>, own.publicId, owner.public_id), { status: 201 });
}
