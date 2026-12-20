export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { createPrivilegedServerClient, getAuthenticatedUser, getMarketplaceActor } from '@/lib/supabase-server';
import {
  apiError,
  apiOk,
  idSchema,
  parseJsonBody,
  sendMessageSchema,
  verifySameOrigin,
} from '@/lib/api-validators';
import { decryptPii, isPiiEncryptionConfigured } from '@/lib/security/pii-crypto';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { createNotification } from '@/lib/notifications';
import type { ContractMessageDTO, CounterpartyContactDTO } from '@/lib/types/api';

const CONTACT_UNLOCKED_STATES = new Set(['APPROVED', 'CURRENTLY_RENTED', 'RETURNED', 'DISPUTED']);

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const params = await ctx.params;
  const authUser = await getAuthenticatedUser(req);
  if (!authUser) return apiError('Sign in is required', 401, 'UNAUTHORIZED');

  const idCheck = idSchema.safeParse(params.id);
  if (!idCheck.success) return apiError('Invalid contract ID', 400, 'VALIDATION_ERROR');

  const admin = createPrivilegedServerClient();
  const { data: contract, error: contractErr } = await admin
    .from('contracts')
    .select('id, state, borrower_id, owner_id, borrower_auth_id, owner_auth_id')
    .eq('id', idCheck.data)
    .maybeSingle();

  if (contractErr || !contract) return apiError('Contract not found', 404, 'NOT_FOUND');
  if (contract.borrower_auth_id !== authUser.id && contract.owner_auth_id !== authUser.id) {
    return apiError('You are not a participant in this contract', 403, 'FORBIDDEN');
  }

  const counterpartyAuthId =
    authUser.id === contract.borrower_auth_id ? contract.owner_auth_id : contract.borrower_auth_id;

  const [messagesRes, counterpartyUserRes, counterpartyProfileRes] = await Promise.all([
    admin
      .from('contract_messages')
      .select('id, contract_id, sender_id, body, created_at')
      .eq('contract_id', contract.id)
      .order('created_at', { ascending: true })
      .limit(100),
    admin.from('users').select('id, name').in('id', [contract.borrower_id, contract.owner_id]),
    CONTACT_UNLOCKED_STATES.has(contract.state) && counterpartyAuthId
      ? admin
          .from('student_profiles')
          .select('hostel_name, phone_number, phone_encrypted')
          .eq('user_id', counterpartyAuthId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  if (messagesRes.error) return apiError('Failed to fetch messages', 500, 'INTERNAL_ERROR');

  const names = new Map<string, string>();
  for (const u of counterpartyUserRes.data ?? []) {
    names.set(u.id as string, u.name as string);
  }

  const counterpartyId =
    authUser.id === contract.borrower_auth_id ? contract.owner_id : contract.borrower_id;

  let contact: CounterpartyContactDTO = {
    unlocked: false,
    name: names.get(counterpartyId) ?? 'Campus Peer',
  };

  if (CONTACT_UNLOCKED_STATES.has(contract.state) && counterpartyProfileRes.data && counterpartyAuthId) {
    const prof = counterpartyProfileRes.data as {
      hostel_name: string;
      phone_number: string;
      phone_encrypted?: string | null;
    };
    let phone = prof.phone_number;
    if (prof.phone_encrypted?.startsWith('enc:v1:') && isPiiEncryptionConfigured()) {
      try {
        phone = decryptPii(prof.phone_encrypted, `student_profiles:${counterpartyAuthId}:phone`);
      } catch {
        phone = prof.phone_number;
      }
    }
    contact = {
      unlocked: true,
      name: names.get(counterpartyId) ?? 'Campus Peer',
      hostelName: prof.hostel_name,
      phoneNumber: phone,
    };
  }

  const messages: ContractMessageDTO[] = (messagesRes.data ?? []).map((m) => ({
    id: m.id as string,
    contractId: m.contract_id as string,
    senderId: m.sender_id as string,
    senderName: names.get(m.sender_id as string) ?? 'Campus Peer',
    body: m.body as string,
    createdAt: m.created_at as string,
  }));

  return apiOk({ messages, contact });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const params = await ctx.params;
  if (!verifySameOrigin(req)) return apiError('Invalid request origin', 403, 'CSRF_FORBIDDEN');

  const authUser = await getAuthenticatedUser(req);
  if (!authUser) return apiError('Sign in is required', 401, 'UNAUTHORIZED');

  const limited = await enforceRateLimit(req, 'contract_message', authUser.id, 40, 300);
  if (limited) return limited;

  const actor = await getMarketplaceActor(req);
  if (!actor || !actor.isVerified) {
    return apiError('Verified student profile is required', 403, 'VERIFICATION_REQUIRED');
  }

  const idCheck = idSchema.safeParse(params.id);
  if (!idCheck.success) return apiError('Invalid contract ID', 400, 'VALIDATION_ERROR');

  const parsed = await parseJsonBody(req, sendMessageSchema);
  if (!parsed.ok) return parsed.response;

  const admin = createPrivilegedServerClient();
  const { data: contract } = await admin
    .from('contracts')
    .select('id, institution_id, borrower_auth_id, owner_auth_id')
    .eq('id', idCheck.data)
    .maybeSingle();

  if (!contract) return apiError('Contract not found', 404, 'NOT_FOUND');
  if (contract.borrower_auth_id !== authUser.id && contract.owner_auth_id !== authUser.id) {
    return apiError('You are not a participant in this contract', 403, 'FORBIDDEN');
  }

  const { data: inserted, error } = await admin
    .from('contract_messages')
    .insert({
      contract_id: contract.id,
      sender_auth_id: authUser.id,
      sender_id: actor.marketplaceUserId,
      body: parsed.data.body,
    })
    .select()
    .single();

  if (error || !inserted) return apiError('Failed to send message', 500, 'INTERNAL_ERROR');

  const recipientAuthId =
    authUser.id === contract.borrower_auth_id ? contract.owner_auth_id : contract.borrower_auth_id;

  await createNotification({
    recipientAuthId,
    institutionId: contract.institution_id ?? 'tiet',
    type: 'NEW_MESSAGE',
    title: `New message from ${actor.name.split(' ')[0]}`,
    body: parsed.data.body.slice(0, 120),
    link: '/rentals',
  });

  const dto: ContractMessageDTO = {
    id: inserted.id as string,
    contractId: inserted.contract_id as string,
    senderId: inserted.sender_id as string,
    senderName: actor.name,
    body: inserted.body as string,
    createdAt: inserted.created_at as string,
  };

  return apiOk(dto, 201);
}
