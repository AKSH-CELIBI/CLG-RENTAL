import { Category, RentalState, STATE_META } from '@/lib/types/marketplace';
import { Describable } from './Describable';

export class RentalItem implements Describable {
  constructor(
    public readonly id: string,
    public ownerId: string,
    public title: string,
    public category: Category,
    public dailyRate: number,
    public securityDeposit: number,
    public replacementCost: number,
    public isRentToOwnAvailable: boolean,
    public currentState: RentalState,
    public ownerName: string = 'Campus Peer',
    public ownerVerified: boolean = false,
  ) {}

  get stateLabel(): string {
    return STATE_META[this.currentState]?.label ?? this.currentState;
  }
  get stateColor(): string {
    return STATE_META[this.currentState]?.color ?? 'var(--state-available)';
  }

  isOpenForRequests(): boolean {
    return this.currentState === RentalState.AVAILABLE || this.currentState === RentalState.AVAILABLE_AGAIN;
  }

  monthlyRate(): number {
    return this.dailyRate * 30;
  }

  rentToOwnEquity(months: number): number {
    return Math.min(this.monthlyRate() * months, this.replacementCost);
  }

  describe(): string {
    return `${this.title} — ₹${this.dailyRate}/day, currently ${this.stateLabel}`;
  }
}
