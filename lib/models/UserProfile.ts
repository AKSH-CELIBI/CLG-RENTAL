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
      .map((part) => part[0])
      .slice(0, 2)
      .join('');
  }

  hasInstitutionalEmail(): boolean {
    return /\.(edu|ac\.in)$/i.test(this.email);
  }

  describe(): string {
    return `${this.name} — ${this.department}, Year ${this.academicYear}${this.isVerified ? ' (verified)' : ' (unverified)'}`;
  }
}
