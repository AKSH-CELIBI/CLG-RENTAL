import { RentalContract } from '@/lib/models/RentalContract';
import { RentalState } from '@/lib/types/marketplace';
import { getAuthHeaders } from '@/lib/supabase-browser';

function toRentalContract(data: Record<string, unknown>): RentalContract {
  return new RentalContract(
    data.id as string,
    data.itemId as string,
    data.borrowerId as string,
    data.ownerId as string,
    data.startDate as string,
    data.endDate as string,
    data.agreedDailyRate as number,
    data.depositAmount as number,
    data.state as RentalState,
    (data.eSignatureHash as string) || '',
  );
}

export class RentalNotOpenError extends Error {}

export class RentalService {
  async listContractsForUser(userId: string) {
    const res = await fetch(`/api/rentals?userId=${encodeURIComponent(userId)}`, { headers: await getAuthHeaders() });
    if (!res.ok) throw new Error('Failed to fetch contracts');
    const data = await res.json();
    return (data as Record<string, unknown>[]).map(toRentalContract);
  }

  async requestRental(itemId: string, borrowerId: string, startDate: string, endDate: string) {
    const res = await fetch('/api/rentals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
      body: JSON.stringify({ itemId, borrowerId, startDate, endDate }),
    });
    if (!res.ok) {
      const err = await res.json();
      if (res.status === 409) throw new RentalNotOpenError(err.error);
      throw new Error(err.error || 'Failed to create rental');
    }
    return toRentalContract(await res.json());
  }

  async advanceContract(contractId: string) {
    const res = await fetch(`/api/rentals/${encodeURIComponent(contractId)}/advance`, { method: 'POST', headers: await getAuthHeaders() });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to advance contract');
    }
    return toRentalContract(await res.json());
  }
}

export const rentalService = new RentalService();
