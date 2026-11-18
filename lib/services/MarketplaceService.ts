import { MarketplaceRequest } from '@/lib/models/MarketplaceRequest';
import { RentalItem } from '@/lib/models/RentalItem';
import { Category, RentalState } from '@/lib/types/marketplace';
import { getAuthHeaders } from '@/lib/supabase-browser';

function toMarketplaceRequest(data: Record<string, unknown>): MarketplaceRequest {
  return new MarketplaceRequest(
    data.id as string,
    data.requesterId as string,
    data.title as string,
    data.category as Category,
    data.description as string,
    data.durationDays as number,
    data.maxBudgetPerDay as number,
    data.urgency as MarketplaceRequest['urgency'],
    data.createdAt as string,
    data.offersCount as number,
  );
}

function toRentalItem(data: Record<string, unknown>): RentalItem {
  return new RentalItem(
    data.id as string,
    data.ownerId as string,
    data.title as string,
    data.category as Category,
    data.dailyRate as number,
    data.securityDeposit as number,
    data.replacementCost as number,
    data.isRentToOwnAvailable as boolean,
    data.currentState as RentalState,
  );
}

type NewItemInput = {\n  title: string;\n  category: Category;\n  dailyRate: number;\n  securityDeposit: number;\n  replacementCost: number;\n  isRentToOwnAvailable: boolean;\n};\n\ntype NewRequestInput = {
  idempotencyKey: string;
  title: string;
  category: Category;
  description: string;
  durationDays: number;
  maxBudgetPerDay: number;
  urgency: MarketplaceRequest['urgency'];
};

export class MarketplaceService {
  async listRequests() {
    const res = await fetch('/api/requests');
    if (!res.ok) throw new Error('Failed to fetch requests');
    const data = await res.json();
    return (data as Record<string, unknown>[]).map(toMarketplaceRequest);
  }

  async postRequest(input: NewRequestInput) {
    const res = await fetch('/api/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
      body: JSON.stringify({ ...input, idempotencyKey: input.idempotencyKey }),
    });
    if (!res.ok) throw new Error('Failed to post request');
    return toMarketplaceRequest(await res.json());
  }

  async listItems() {
    const res = await fetch('/api/items');
    if (!res.ok) throw new Error('Failed to fetch items');
    const data = await res.json();
    return (data as Record<string, unknown>[]).map(toRentalItem);
  }

  async postItem(input: NewItemInput) {\n    const res = await fetch('/api/items', {\n      method: 'POST',\n      headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },\n      body: JSON.stringify(input),\n    });\n    if (!res.ok) throw new Error('Failed to list item');\n    return toRentalItem(await res.json());\n  }\n\n  async findMatches(category: Category) {
    const res = await fetch(`/api/items?category=${encodeURIComponent(category)}`);
    if (!res.ok) throw new Error('Failed to fetch matching items');
    const data = await res.json();
    return (data as Record<string, unknown>[]).map(toRentalItem);
  }
}

export const marketplaceService = new MarketplaceService();
