export interface AnalyticsSnapshot {
  demandByCategory: Record<string, number>;
  activeContracts: number;
  verifiedUserRate: number;
  estimatedSavingsVsBuying: number;
  itemsKeptInCirculation: number;
  estimatedEwasteAvoidedKg: number;
  systemSummary: string;
}

export class AnalyticsService {
  async getSnapshot(): Promise<AnalyticsSnapshot> {
    const res = await fetch('/api/analytics');
    if (!res.ok) throw new Error('Failed to fetch analytics');
    return (await res.json()) as AnalyticsSnapshot;
  }
}

export const analyticsService = new AnalyticsService();
