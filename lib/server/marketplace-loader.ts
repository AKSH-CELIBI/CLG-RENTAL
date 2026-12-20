import { createPrivilegedServerClient, getAuthenticatedUser, getMarketplaceActor } from '@/lib/supabase-server';
import type { MarketplaceRequestDTO, PaginatedResponse, RentalItemDTO } from '@/lib/types/api';
import type { Category, RentalState, Urgency } from '@/lib/types/marketplace';

export async function loadInitialMarketplaceData(): Promise<{
  requests: PaginatedResponse<MarketplaceRequestDTO>;
  items: PaginatedResponse<RentalItemDTO>;
}> {
  if (!(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL) || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return {
      requests: { items: [], total: 0, limit: 25, offset: 0 },
      items: { items: [], total: 0, limit: 50, offset: 0 },
    };
  }

  try {
    const authUser = await getAuthenticatedUser();
    const actor = authUser ? await getMarketplaceActor() : null;
    const institutionId = actor?.institutionId ?? 'tiet';
    const admin = createPrivilegedServerClient();

    const [reqRes, itemRes] = await Promise.all([
      admin
        .from('requests')
        .select('*', { count: 'exact' })
        .eq('institution_id', institutionId)
        .order('created_at', { ascending: false })
        .range(0, 24),
      admin
        .from('items')
        .select('*', { count: 'exact' })
        .eq('institution_id', institutionId)
        .in('current_state', ['AVAILABLE', 'AVAILABLE_AGAIN'])
        .range(0, 49),
    ]);

    const reqRows = (reqRes.data ?? []) as Record<string, unknown>[];
    const itemRows = (itemRes.data ?? []) as Record<string, unknown>[];
    const cardMap = new Map<string, { name: string; is_verified: boolean }>();

    if (authUser) {
      const ids = Array.from(
        new Set([
          ...reqRows.map((r) => r.requester_id as string),
          ...itemRows.map((i) => i.owner_id as string),
        ]),
      );
      if (ids.length > 0) {
        const { data: cards } = await admin.from('users').select('id, name, is_verified').in('id', ids);
        for (const c of cards ?? []) {
          cardMap.set(c.id as string, { name: c.name as string, is_verified: Boolean(c.is_verified) });
        }
      }
    }

    const mappedRequests: MarketplaceRequestDTO[] = reqRows.map((row) => {
      const card = cardMap.get(row.requester_id as string);
      return {
        id: row.id as string,
        requesterId: authUser ? (row.requester_id as string) : 'campus-peer',
        requesterName: authUser ? card?.name ?? 'Campus Peer' : 'Verified Peer',
        requesterVerified: authUser ? Boolean(card?.is_verified) : false,
        institutionId: (row.institution_id as string) ?? 'tiet',
        title: row.title as string,
        category: row.category as Category,
        description: (row.description as string) ?? '',
        durationDays: Number(row.duration_days),
        maxBudgetPerDay: Number(row.max_budget_per_day),
        urgency: row.urgency as Urgency,
        createdAt: row.created_at as string,
        offersCount: Number(row.offers_count ?? 0),
      };
    });

    const mappedItems: RentalItemDTO[] = itemRows.map((row) => {
      const card = cardMap.get(row.owner_id as string);
      return {
        id: row.id as string,
        ownerId: authUser ? (row.owner_id as string) : 'campus-peer',
        ownerName: authUser ? card?.name ?? 'Campus Peer' : 'Verified Peer',
        ownerVerified: authUser ? Boolean(card?.is_verified) : false,
        institutionId: (row.institution_id as string) ?? 'tiet',
        title: row.title as string,
        category: row.category as Category,
        dailyRate: Number(row.daily_rate),
        securityDeposit: Number(row.security_deposit),
        replacementCost: Number(row.replacement_cost),
        isRentToOwnAvailable: Boolean(row.is_rent_to_own_available),
        currentState: row.current_state as RentalState,
      };
    });

    return {
      requests: {
        items: mappedRequests,
        total: reqRes.count ?? mappedRequests.length,
        limit: 25,
        offset: 0,
      },
      items: {
        items: mappedItems,
        total: itemRes.count ?? mappedItems.length,
        limit: 50,
        offset: 0,
      },
    };
  } catch {
    return {
      requests: { items: [], total: 0, limit: 25, offset: 0 },
      items: { items: [], total: 0, limit: 50, offset: 0 },
    };
  }
}
