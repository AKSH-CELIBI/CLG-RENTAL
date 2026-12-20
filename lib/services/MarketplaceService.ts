import { MarketplaceRequest } from '@/lib/models/MarketplaceRequest';
import { RentalItem } from '@/lib/models/RentalItem';
import type {
  MarketplaceRequestDTO,
  PaginatedResponse,
  RentalContractDTO,
  RentalItemDTO,
  RentalOfferDTO,
} from '@/lib/types/api';
import { Category, Urgency } from '@/lib/types/marketplace';

function toMarketplaceRequest(data: MarketplaceRequestDTO): MarketplaceRequest {
  return new MarketplaceRequest(
    data.id,
    data.requesterId,
    data.title,
    data.category,
    data.description,
    data.durationDays,
    data.maxBudgetPerDay,
    data.urgency,
    data.createdAt,
    data.offersCount,
    data.requesterName ?? 'Campus Peer',
    Boolean(data.requesterVerified),
  );
}

function toRentalItem(data: RentalItemDTO): RentalItem {
  return new RentalItem(
    data.id,
    data.ownerId,
    data.title,
    data.category,
    data.dailyRate,
    data.securityDeposit,
    data.replacementCost,
    data.isRentToOwnAvailable,
    data.currentState,
    data.ownerName ?? 'Campus Peer',
    Boolean(data.ownerVerified),
  );
}

async function extractError(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string };
    return body.error || fallback;
  } catch {
    return fallback;
  }
}

type NewRequestInput = {
  idempotencyKey: string;
  title: string;
  category: Category;
  description: string;
  durationDays: number;
  maxBudgetPerDay: number;
  urgency: Urgency;
};

type NewItemInput = {
  title: string;
  category: Category;
  dailyRate: number;
  securityDeposit: number;
  replacementCost: number;
  isRentToOwnAvailable: boolean;
};

export class MarketplaceService {
  async listRequests(params?: { limit?: number; offset?: number; category?: Category; q?: string }) {
    const search = new URLSearchParams();
    if (params?.limit) search.set('limit', String(params.limit));
    if (params?.offset) search.set('offset', String(params.offset));
    if (params?.category) search.set('category', params.category);
    if (params?.q) search.set('q', params.q);

    const res = await fetch(`/api/requests?${search.toString()}`, { credentials: 'same-origin' });
    if (!res.ok) throw new Error(await extractError(res, 'Failed to fetch requests'));
    const data = (await res.json()) as PaginatedResponse<MarketplaceRequestDTO>;
    return {
      items: data.items.map(toMarketplaceRequest),
      total: data.total,
    };
  }

  async postRequest(input: NewRequestInput) {
    const res = await fetch('/api/requests', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error(await extractError(res, 'Failed to post request'));
    return toMarketplaceRequest((await res.json()) as MarketplaceRequestDTO);
  }

  async listItems(params?: { limit?: number; offset?: number; category?: Category; onlyOpen?: boolean; mine?: boolean }) {
    const search = new URLSearchParams();
    if (params?.limit) search.set('limit', String(params.limit));
    if (params?.offset) search.set('offset', String(params.offset));
    if (params?.category) search.set('category', params.category);
    if (params?.onlyOpen) search.set('onlyOpen', 'true');
    if (params?.mine) search.set('mine', 'true');

    const res = await fetch(`/api/items?${search.toString()}`, { credentials: 'same-origin' });
    if (!res.ok) throw new Error(await extractError(res, 'Failed to fetch items'));
    const data = (await res.json()) as PaginatedResponse<RentalItemDTO>;
    return {
      items: data.items.map(toRentalItem),
      total: data.total,
    };
  }

  async createItem(input: NewItemInput) {
    const res = await fetch('/api/items', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error(await extractError(res, 'Failed to list item'));
    return toRentalItem((await res.json()) as RentalItemDTO);
  }

  async listOffers(requestId: string): Promise<RentalOfferDTO[]> {
    const res = await fetch(`/api/offers?requestId=${encodeURIComponent(requestId)}`, {
      credentials: 'same-origin',
    });
    if (!res.ok) throw new Error(await extractError(res, 'Failed to fetch offers'));
    return (await res.json()) as RentalOfferDTO[];
  }

  async sendOffer(input: { requestId: string; itemId: string; proposedDailyRate: number; message: string }) {
    const res = await fetch('/api/offers', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error(await extractError(res, 'Failed to send offer'));
    return (await res.json()) as RentalOfferDTO;
  }

  async acceptOffer(offerId: string, startDate: string, endDate: string): Promise<RentalContractDTO> {
    const res = await fetch(`/api/offers/${encodeURIComponent(offerId)}/accept`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ startDate, endDate }),
    });
    if (!res.ok) throw new Error(await extractError(res, 'Failed to accept offer'));
    return (await res.json()) as RentalContractDTO;
  }
}

export const marketplaceService = new MarketplaceService();
