import { RENTAL_STATE_ORDER, RentalState } from '@/lib/types/marketplace';
import { Describable } from './Describable';

export class InvalidStateTransitionError extends Error {}

export class RentalContract implements Describable {
  constructor(
    public readonly id: string,
    public itemId: string,
    public borrowerId: string,
    public ownerId: string,
    public startDate: string,
    public endDate: string,
    public agreedDailyRate: number,
    public depositAmount: number,
    public state: RentalState,
    public eSignatureHash: string = '',
  ) {}

  private get stateIndex(): number {
    return RENTAL_STATE_ORDER.indexOf(this.state);
  }

  isAtFinalStage(): boolean {
    return this.stateIndex === RENTAL_STATE_ORDER.length - 1;
  }

  advance(): RentalState {
    if (this.isAtFinalStage()) {
      throw new InvalidStateTransitionError(`Contract ${this.id} is already at its final stage (${this.state}).`);
    }
    this.state = RENTAL_STATE_ORDER[this.stateIndex + 1];
    return this.state;
  }

  durationDays(): number {
    return Math.max(1, Math.round((+new Date(this.endDate) - +new Date(this.startDate)) / 86_400_000));
  }

  totalRentalFee(): number {
    return this.durationDays() * this.agreedDailyRate;
  }

  describe(): string {
    return `Contract ${this.id}: ${this.state}, ${this.startDate} → ${this.endDate}`;
  }
}
