import type { AnalyticsSnapshotDTO } from '@/lib/types/api';

export type AnalyticsSnapshot = AnalyticsSnapshotDTO;

export class AnalyticsService {
  async getSnapshot(): Promise<AnalyticsSnapshot> {
    const res = await fetch('/api/analytics', { credentials: 'same-origin' });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || 'Failed to fetch analytics');
    }
    return (await res.json()) as AnalyticsSnapshot;
  }
}

export const analyticsService = new AnalyticsService();
