import { Category, Urgency } from '@/lib/types/marketplace';
import { Describable } from './Describable';

export class MarketplaceRequest implements Describable {
  constructor(
    public readonly id: string,
    public requesterId: string,
    public title: string,
    public category: Category,
    public description: string,
    public durationDays: number,
    public maxBudgetPerDay: number,
    public urgency: Urgency,
    public createdAt: string,
    public offersCount: number = 0,
    public requesterName: string = 'Campus Peer',
    public requesterVerified: boolean = false,
  ) {}

  totalBudget(): number {
    return this.durationDays * this.maxBudgetPerDay;
  }

  describe(): string {
    return `${this.title} — needed for ${this.durationDays}d, up to ₹${this.maxBudgetPerDay}/day (${this.urgency})`;
  }
}
