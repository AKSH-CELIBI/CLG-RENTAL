export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createPrivilegedServerClient, createServerClient } from '@/lib/supabase-server';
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

export async function GET(req: NextRequest) {
  const rawUserId = req.nextUrl.searchParams.get('userId');
  if (!rawUserId) return apiError('userId is required', 400);

  const userId = sanitizeId(rawUserId);
  if (!userId) return apiError('Invalid userId', 400);

  const supabase = createServerClient();
  const { data: borrowerContracts, error: bErr } = await supabase
    .from('contracts')
    .select('*')
    .eq('borrower_id', userId);
  if (bErr) return apiError('Failed to fetch contracts', 500);

  const { data: ownerContracts, error: oErr } = await supabase
    .from('contracts')
    .select('*')
    .eq('owner_id', userId);
  if (oErr) return apiError('Failed to fetch contracts', 500);

  const seen = new Set<string>();
  const merged = [...(borrowerContracts || []), ...(ownerContracts || [])].filter((c) => {
    const dup = seen.has(c.id);
    seen.add(c.id);
    return !dup;
  });

  return NextResponse.json((merged as Record<string, unknown>[]).map(mapContract));
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return apiError('Invalid JSON body', 400);
  }

  if (!isString(body.itemId)) return apiError('itemId is required', 400);
  if (!isString(body.borrowerId)) return apiError('borrowerId is required', 400);
  if (!isString(body.startDate) || !isISODate(body.startDate))
    return apiError('startDate must be a valid ISO date (YYYY-MM-DD)', 400);
  if (!isString(body.endDate) || !isISODate(body.endDate))
    return apiError('endDate must be a valid ISO date (YYYY-MM-DD)', 400);
  if (new Date(body.endDate) <= new Date(body.startDate))
    return apiError('endDate must be after startDate', 400);

  const supabase = createPrivilegedServerClient();
  const itemId = sanitizeId(body.itemId);
  const borrowerId = sanitizeId(body.borrowerId);

  const { data: itemData, error: itemError } = await supabase
    .from('items')
    .select('id, current_state')
    .eq('id', itemId)
    .maybeSingle();
  if (itemError) return apiError('Failed to fetch item', 500);
  if (!itemData) return apiError('Item not found', 404);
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
