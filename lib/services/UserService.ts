import { UserProfile } from '@/lib/models/UserProfile';

function toUserProfile(data: Record<string, unknown>): UserProfile {
  return new UserProfile(
    data.id as string,
    data.name as string,
    data.email as string,
    data.collegeId as string,
    data.department as string,
    data.academicYear as number,
    data.isVerified as boolean,
    data.trustScore as number,
  );
}

export class UserService {
  async list() {
    const res = await fetch('/api/users');
    if (!res.ok) throw new Error('Failed to fetch users');
    const data = await res.json();
    return (data as Record<string, unknown>[]).map(toUserProfile);
  }

  async get(id: string) {
    const res = await fetch(`/api/users/${encodeURIComponent(id)}`);
    if (!res.ok) return undefined;
    return toUserProfile(await res.json());
  }
}

export const userService = new UserService();
