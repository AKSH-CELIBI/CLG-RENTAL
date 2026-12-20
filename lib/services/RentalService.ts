import { RentalContract } from '@/lib/models/RentalContract';
import type { PaginatedResponse, RentalContractDTO } from '@/lib/types/api';
import { ContractAction } from '@/lib/types/marketplace';

function toRentalContract(data: RentalContractDTO): RentalContract {
  return new RentalContract(
    data.id,
    data.itemId,
    data.borrowerId,
    data.ownerId,
    data.startDate,
    data.endDate,
    data.agreedDailyRate,
    data.depositAmount,
    data.state,
    data.eSignatureHash || '',
    data.itemTitle,
    data.borrowerName,
    data.ownerName,
    data.rejectedReason ?? null,
  );
}

export class RentalNotOpenError extends Error {}

export class RentalService {
  async listContracts(params?: { limit?: number; offset?: number }) {
    const search = new URLSearchParams();
    if (params?.limit) search.set('limit', String(params.limit));
    if (params?.offset) search.set('offset', String(params.offset));

    const res = await fetch(`/api/rentals?${search.toString()}`, { credentials: 'same-origin' });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || 'Failed to fetch contracts');
    }
    const data = (await res.json()) as PaginatedResponse<RentalContractDTO>;
    return {
      items: data.items.map(toRentalContract),
      total: data.total,
    };
  }

  async requestRental(itemId: string, startDate: string, endDate: string, requestId?: string) {
    const res = await fetch('/api/rentals', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId, startDate, endDate, requestId }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.status === 409) throw new RentalNotOpenError(err.error || 'Item is not open');
      throw new Error(err.error || 'Failed to create rental');
    }
    return toRentalContract((await res.json()) as RentalContractDTO);
  }

  async transitionContract(contractId: string, action: ContractAction, reason?: string) {
    const res = await fetch(`/api/rentals/${encodeURIComponent(contractId)}/advance`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, reason }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || 'Failed to update contract');
    }
    return toRentalContract((await res.json()) as RentalContractDTO);
  }
}

export const rentalService = new RentalService();
