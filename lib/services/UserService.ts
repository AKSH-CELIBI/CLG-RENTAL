import { UserProfile } from '@/lib/models/UserProfile';
import type { CampusUserCardDTO, PaginatedResponse } from '@/lib/types/api';

function toUserProfile(data: CampusUserCardDTO): UserProfile {
  return new UserProfile(
    data.id,
    data.name,
    '',
    '',
    data.department,
    data.academicYear,
    data.isVerified,
    data.trustScore,
  );
}

export class UserService {
  async list(params?: { limit?: number; offset?: number }) {
    const search = new URLSearchParams();
    if (params?.limit) search.set('limit', String(params.limit));
    if (params?.offset) search.set('offset', String(params.offset));
    const res = await fetch(`/api/users?${search.toString()}`, { credentials: 'same-origin' });
    if (!res.ok) throw new Error('Failed to fetch campus members');
    const data = (await res.json()) as PaginatedResponse<CampusUserCardDTO>;
    return data.items.map(toUserProfile);
  }

  async get(id: string) {
    const res = await fetch(`/api/users/${encodeURIComponent(id)}`, { credentials: 'same-origin' });
    if (!res.ok) return undefined;
    return toUserProfile((await res.json()) as CampusUserCardDTO);
  }
}

export const userService = new UserService();
