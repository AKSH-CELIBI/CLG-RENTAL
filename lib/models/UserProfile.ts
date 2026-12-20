import { Describable } from './Describable';

export class UserProfile implements Describable {
  constructor(
    public readonly id: string,
    public name: string,
    public email: string,
    public collegeId: string,
    public department: string,
    public academicYear: number,
    public isVerified: boolean,
    public trustScore: number,
  ) {}

  get initials(): string {
    return this.name
      .split(' ')
      .filter(Boolean)
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  }

  hasInstitutionalEmail(allowedDomains: string[] = ['thapar.edu']): boolean {
    const domain = this.email.trim().toLowerCase().split('@')[1];
    return Boolean(domain && allowedDomains.includes(domain));
  }

  describe(): string {
    return `${this.name} — ${this.department}, Year ${this.academicYear}${this.isVerified ? ' (verified)' : ' (unverified)'}`;
  }
}
