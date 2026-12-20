import {
  CONTRACT_LIFECYCLE_ORDER,
  ContractAction,
  RentalState,
} from '@/lib/types/marketplace';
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
    public itemTitle?: string,
    public borrowerName?: string,
    public ownerName?: string,
    public rejectedReason: string | null = null,
  ) {}

  private get stateIndex(): number {
    return CONTRACT_LIFECYCLE_ORDER.indexOf(this.state);
  }

  isTerminal(): boolean {
    return (
      this.state === RentalState.COMPLETED ||
      this.state === RentalState.REJECTED ||
      this.state === RentalState.CANCELLED ||
      this.state === RentalState.DISPUTED
    );
  }

  isAtFinalStage(): boolean {
    return this.isTerminal() || this.stateIndex === CONTRACT_LIFECYCLE_ORDER.length - 1;
  }

  availableActionsFor(actorId: string): { action: ContractAction; label: string; variant: 'primary' | 'danger' | 'secondary' }[] {
    const isOwner = actorId === this.ownerId;
    const isBorrower = actorId === this.borrowerId;

    switch (this.state) {
      case RentalState.RENTAL_REQUESTED:
        if (isOwner) {
          return [
            { action: 'APPROVE', label: 'Accept request', variant: 'primary' },
            { action: 'REJECT', label: 'Decline', variant: 'danger' },
          ];
        }
        if (isBorrower) {
          return [{ action: 'CANCEL', label: 'Cancel request', variant: 'secondary' }];
        }
        return [];

      case RentalState.APPROVED:
        if (isBorrower) {
          return [
            { action: 'START_RENTAL', label: 'Confirm handover', variant: 'primary' },
            { action: 'CANCEL', label: 'Cancel booking', variant: 'secondary' },
          ];
        }
        return [];

      case RentalState.CURRENTLY_RENTED:
        if (isBorrower) {
          return [{ action: 'INITIATE_RETURN', label: 'Mark as returned', variant: 'primary' }];
        }
        return [];

      case RentalState.RETURNED:
        if (isOwner) {
          return [
            {
              action: 'CONFIRM_RETURN',
              label: 'Confirm condition & release deposit',
              variant: 'primary',
            },
          ];
        }
        return [];

      default:
        return [];
    }
  }

  durationDays(): number {
    const startMs = Date.parse(`${this.startDate}T00:00:00Z`);
    const endMs = Date.parse(`${this.endDate}T00:00:00Z`);
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) return 1;
    return Math.max(1, Math.round((endMs - startMs) / 86_400_000));
  }

  totalRentalFee(): number {
    return this.durationDays() * this.agreedDailyRate;
  }

  describe(): string {
    return `Contract ${this.id}: ${this.state}, ${this.startDate} → ${this.endDate}`;
  }
}
