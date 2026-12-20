import { createPrivilegedServerClient } from '@/lib/supabase-server';
import { RazorpayAdapter } from './razorpay-adapter';
import { calculateSplitPaise, type PaymentProviderAdapter, type PaymentProviderName } from './types';

export function getPaymentAdapter(provider: PaymentProviderName = 'razorpay'): PaymentProviderAdapter {
  switch (provider) {
    case 'razorpay':
      return new RazorpayAdapter();
    default:
      throw new Error(`Unsupported payment provider: ${provider}`);
  }
}

export async function createHostedOrderForContract(params: {
  contractId: string;
  borrowerAuthId: string;
  borrowerEmail: string;
  borrowerName: string;
  idempotencyKey: string;
  callbackBaseUrl: string;
  provider?: PaymentProviderName;
}) {
  const admin = createPrivilegedServerClient();

  const { data: existingOrder } = await admin
    .from('payment_orders')
    .select('*')
    .eq('contract_id', params.contractId)
    .eq('idempotency_key', params.idempotencyKey)
    .maybeSingle();

  if (existingOrder) {
    return existingOrder;
  }

  const { data: contract, error: contractErr } = await admin
    .from('contracts')
    .select('*')
    .eq('id', params.contractId)
    .maybeSingle();

  if (contractErr || !contract) {
    throw Object.assign(new Error('Contract not found'), { status: 404 });
  }
  if (contract.borrower_auth_id !== params.borrowerAuthId) {
    throw Object.assign(new Error('Only the borrower can initiate payment for this contract'), { status: 403 });
  }
  if (contract.state !== 'APPROVED') {
    throw Object.assign(new Error('Payment can only be created after owner approval'), { status: 409 });
  }

  const startMs = Date.parse(`${contract.start_date}T00:00:00Z`);
  const endMs = Date.parse(`${contract.end_date}T00:00:00Z`);
  const days = Math.max(1, Math.round((endMs - startMs) / 86_400_000));

  const split = calculateSplitPaise(
    Number(contract.agreed_daily_rate),
    days,
    Number(contract.deposit_amount),
    2000,
  );

  const orderId = crypto.randomUUID();
  const adapter = getPaymentAdapter(params.provider ?? 'razorpay');

  const checkout = await adapter.createHostedCheckout({
    orderId,
    contractId: contract.id,
    amountPaise: split.totalPayablePaise,
    currency: 'INR',
    description: `Campus Rental Contract ${contract.id}`,
    customerEmail: params.borrowerEmail,
    customerName: params.borrowerName,
    callbackUrl: `${params.callbackBaseUrl}/rentals`,
    idempotencyKey: params.idempotencyKey,
  });

  const { data: inserted, error: insertErr } = await admin
    .from('payment_orders')
    .insert({
      id: orderId,
      contract_id: contract.id,
      institution_id: contract.institution_id ?? 'tiet',
      borrower_auth_id: contract.borrower_auth_id,
      owner_auth_id: contract.owner_auth_id,
      provider: adapter.name,
      provider_order_id: checkout.providerOrderId,
      idempotency_key: params.idempotencyKey,
      currency: 'INR',
      rental_fee_paise: split.rentalFeePaise,
      deposit_paise: split.depositPaise,
      platform_fee_paise: split.platformFeePaise,
      owner_payout_paise: split.ownerPayoutPaise,
      total_payable_paise: split.totalPayablePaise,
      status: 'PENDING',
      checkout_url: checkout.checkoutUrl,
    })
    .select()
    .single();

  if (insertErr || !inserted) {
    throw Object.assign(new Error('Failed to record payment order'), { status: 500 });
  }

  return inserted;
}

export async function processPaymentRefund(params: {
  orderId: string;
  actorAuthId: string;
  refundRentalPaise: number;
  refundDepositPaise: number;
  idempotencyKey: string;
  reason: string;
}) {
  const admin = createPrivilegedServerClient();
  const { data: order, error } = await admin
    .from('payment_orders')
    .select('*')
    .eq('id', params.orderId)
    .maybeSingle();

  if (error || !order) {
    throw Object.assign(new Error('Payment order not found'), { status: 404 });
  }
  if (order.owner_auth_id !== params.actorAuthId) {
    throw Object.assign(new Error('Only the owner can trigger a deposit/rental refund'), { status: 403 });
  }
  if (!order.provider_payment_id) {
    throw Object.assign(new Error('Order has no captured provider payment ID'), { status: 409 });
  }
  if (params.refundRentalPaise > Number(order.rental_fee_paise) || params.refundDepositPaise > Number(order.deposit_paise)) {
    throw Object.assign(new Error('Refund amount exceeds captured rental/deposit balance'), { status: 400 });
  }

  const totalRefundPaise = params.refundRentalPaise + params.refundDepositPaise;
  if (totalRefundPaise <= 0) {
    throw Object.assign(new Error('Total refund must be positive'), { status: 400 });
  }

  const commissionReversalPaise =
    Number(order.rental_fee_paise) > 0
      ? Math.round((Number(order.platform_fee_paise) * params.refundRentalPaise) / Number(order.rental_fee_paise))
      : 0;

  const adapter = getPaymentAdapter((order.provider as PaymentProviderName) || 'razorpay');
  const refundRes = await adapter.createRefund({
    providerPaymentId: order.provider_payment_id,
    amountPaise: totalRefundPaise,
    idempotencyKey: params.idempotencyKey,
    reason: params.reason,
  });

  const { data: updated, error: rpcErr } = await admin.rpc('record_payment_refund', {
    p_order_id: order.id,
    p_refund_rental_paise: params.refundRentalPaise,
    p_refund_deposit_paise: params.refundDepositPaise,
    p_commission_reversal_paise: commissionReversalPaise,
    p_provider_refund_id: refundRes.providerRefundId,
    p_idempotency_key: params.idempotencyKey,
  });

  if (rpcErr || !updated) {
    throw Object.assign(new Error('Failed to post refund ledger entries'), { status: 500 });
  }

  return updated;
}

export async function reconcilePendingOrders() {
  const admin = createPrivilegedServerClient();
  const cutoffIso = new Date(Date.now() - 15 * 60_000).toISOString();

  const { data: pendingOrders, error } = await admin
    .from('payment_orders')
    .select('*')
    .in('status', ['CREATED', 'PENDING'])
    .lt('created_at', cutoffIso)
    .limit(50);

  if (error || !pendingOrders) return { checked: 0, updated: 0 };

  let updatedCount = 0;
  for (const order of pendingOrders) {
    if (!order.provider_order_id) continue;
    const adapter = getPaymentAdapter((order.provider as PaymentProviderName) || 'razorpay');
    const remote = await adapter.fetchOrderOrPaymentStatus(order.provider_order_id, order.provider_payment_id);

    if (remote.status === 'captured' && remote.providerPaymentId) {
      await admin.rpc('record_payment_capture', {
        p_order_id: order.id,
        p_provider_payment_id: remote.providerPaymentId,
      });
      updatedCount += 1;
    } else if (remote.status === 'failed') {
      await admin
        .from('payment_orders')
        .update({ status: 'FAILED', reconciled_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('id', order.id);
      updatedCount += 1;
    } else {
      await admin
        .from('payment_orders')
        .update({ reconciled_at: new Date().toISOString() })
        .eq('id', order.id);
    }
  }

  return { checked: pendingOrders.length, updated: updatedCount };
}
