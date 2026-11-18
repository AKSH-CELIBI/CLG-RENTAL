export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createPrivilegedServerClient, getAuthenticatedUser } from '@/lib/supabase-server';
import { RENTAL_STATE_ORDER } from '@/lib/types/marketplace';
import { apiError, sanitizeId } from '@/lib/api-validators';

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

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getAuthenticatedUser(req);
  if (!user) return apiError('Sign in is required to update a rental', 401);

  const supabase = createPrivilegedServerClient();
  const contractId = sanitizeId(params.id);
  if (!contractId) return apiError('Invalid contract id', 400);

  const { data: profile, error: profileError } = await supabase
    .from('student_profiles')
    .select('roll_number')
    .eq('user_id', user.id)
    .maybeSingle();
  if (profileError) return apiError('Failed to verify student profile', 500);
  if (!profile?.roll_number) return apiError('Complete your student profile before updating a rental', 422);

  const { data: contractData, error: contractError } = await supabase
    .from('contracts')
    .select('*')
    .eq('id', contractId)
    .maybeSingle();
  if (contractError) return apiError('Failed to fetch contract', 500);
  if (!contractData) return apiError('Contract not found', 404);

  const contract = contractData as Record<string, unknown>;
  const currentState = contract.state as string;
  const currentIndex = RENTAL_STATE_ORDER.indexOf(currentState as (typeof RENTAL_STATE_ORDER)[number]);
  if (currentIndex === -1) return apiError('Contract has an invalid state', 500);
  if (currentIndex === RENTAL_STATE_ORDER.length - 1) return apiError('Contract is already at its final stage', 409);

  const actorId = profile.roll_number;
  const expectedActor = currentState === 'RENTAL_REQUESTED' || currentState === 'RETURNED'
    ? contract.owner_id
    : contract.borrower_id;
  if (actorId !== expectedActor) return apiError('You are not authorized to advance this rental stage', 403);

  const { data: updated, error: advanceError } = await supabase.rpc('advance_rental_contract', {
    p_contract_id: contractId,
  });
  if (advanceError || !updated) return apiError('Contract could not be advanced', 409);

  const updatedContract = updated as Record<string, unknown>;
  const participantIds = [...new Set([String(updatedContract.borrower_id), String(updatedContract.owner_id)])];
  const { data: participants, error: participantError } = await supabase
    .from('users')
    .select('id, public_id')
    .in('id', participantIds);
  if (participantError) return apiError('Contract advanced, but participant details could not be loaded', 500);

  const publicIds = new Map((participants || []).map((participant) => [String(participant.id), String(participant.public_id)]));
  const publicBorrowerId = publicIds.get(String(updatedContract.borrower_id));
  const publicOwnerId = publicIds.get(String(updatedContract.owner_id));
  if (!publicBorrowerId || !publicOwnerId) return apiError('Contract advanced, but participant profiles could not be resolved', 500);

  return NextResponse.json(mapContract(updatedContract, publicBorrowerId, publicOwnerId));
}
