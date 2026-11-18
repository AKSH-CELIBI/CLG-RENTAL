export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase-server';
import { RentalState } from '@/lib/types/marketplace';
import { apiError } from '@/lib/api-validators';

const AVG_ITEM_WEIGHT_KG = 1.4;

export async function GET() {
  const supabase = createServerClient();

  const [usersRes, itemsRes, requestsRes, contractsRes] = await Promise.all([
    supabase.from('users').select('*'),
    supabase.from('items').select('*'),
    supabase.from('requests').select('*'),
    supabase.from('contracts').select('*'),
  ]);

  if (usersRes.error || itemsRes.error || requestsRes.error || contractsRes.error) {
    return apiError('Failed to fetch analytics data', 500);
  }

  const users = usersRes.data as Record<string, unknown>[];
  const items = itemsRes.data as Record<string, unknown>[];
  const requests = requestsRes.data as Record<string, unknown>[];
  const contracts = contractsRes.data as Record<string, unknown>[];

  const demandByCategory: Record<string, number> = {};
  requests.forEach((r) => {
    const cat = r.category as string;
    demandByCategory[cat] = (demandByCategory[cat] || 0) + 1;
  });

  const activeContracts = contracts.filter((c) => c.state === RentalState.CURRENTLY_RENTED).length;

  const verifiedUsers = users.filter((u) => u.is_verified).length;
  const verifiedUserRate = users.length > 0 ? verifiedUsers / users.length : 0;

  const estimatedSavingsVsBuying = contracts.reduce((sum, c) => {
    const item = items.find((i) => i.id === c.item_id);
    if (!item) return sum;
    const days = Math.max(
      1,
      Math.round((+new Date(c.end_date as string) - +new Date(c.start_date as string)) / 86_400_000),
    );
    const rentalFee = days * Number(c.agreed_daily_rate);
    return sum + Math.max(0, Number(item.replacement_cost) - rentalFee - Number(c.deposit_amount));
  }, 0);

  const itemsKeptInCirculation = items.filter((i) => i.current_state !== RentalState.AVAILABLE).length;

  const circulatingElectronics = items.filter(
    (i) =>
      i.current_state !== RentalState.AVAILABLE &&
      (i.category === 'Electronics' || i.category === 'Lab Equipment'),
  );
  const estimatedEwasteAvoidedKg = Math.round(circulatingElectronics.length * AVG_ITEM_WEIGHT_KG * 10) / 10;

  const systemSummary = `${users.length} user(s) · ${items.length} item(s) · ${requests.length} request(s) · ${contracts.length} contract(s)`;

  return NextResponse.json({
    demandByCategory,
    activeContracts,
    verifiedUserRate,
    estimatedSavingsVsBuying,
    itemsKeptInCirculation,
    estimatedEwasteAvoidedKg,
    systemSummary,
  });
}
