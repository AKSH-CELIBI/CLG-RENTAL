export enum RentalState {
  AVAILABLE = 'AVAILABLE',
  RENTAL_REQUESTED = 'RENTAL_REQUESTED',
  APPROVED = 'APPROVED',
  CURRENTLY_RENTED = 'CURRENTLY_RENTED',
  RETURNED = 'RETURNED',
  COMPLETED = 'COMPLETED',
  AVAILABLE_AGAIN = 'AVAILABLE_AGAIN',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
  DISPUTED = 'DISPUTED',
}

export const CONTRACT_LIFECYCLE_ORDER: RentalState[] = [
  RentalState.RENTAL_REQUESTED,
  RentalState.APPROVED,
  RentalState.CURRENTLY_RENTED,
  RentalState.RETURNED,
  RentalState.COMPLETED,
];

/** @deprecated Use CONTRACT_LIFECYCLE_ORDER for contracts */
export const RENTAL_STATE_ORDER: RentalState[] = CONTRACT_LIFECYCLE_ORDER;

export type ContractAction =
  | 'APPROVE'
  | 'REJECT'
  | 'CANCEL'
  | 'START_RENTAL'
  | 'INITIATE_RETURN'
  | 'CONFIRM_RETURN';

export const STATE_META: Record<RentalState, { label: string; color: string }> = {
  [RentalState.AVAILABLE]: { label: 'Open', color: 'var(--state-available)' },
  [RentalState.RENTAL_REQUESTED]: { label: 'Pending', color: 'var(--state-pending)' },
  [RentalState.APPROVED]: { label: 'Accepted', color: 'var(--state-approved)' },
  [RentalState.CURRENTLY_RENTED]: { label: 'Active', color: 'var(--state-active)' },
  [RentalState.RETURNED]: { label: 'Return Pending', color: 'var(--state-returned)' },
  [RentalState.COMPLETED]: { label: 'Completed', color: 'var(--state-available)' },
  [RentalState.AVAILABLE_AGAIN]: { label: 'Open', color: 'var(--state-available)' },
  [RentalState.REJECTED]: { label: 'Declined', color: '#dc2626' },
  [RentalState.CANCELLED]: { label: 'Cancelled', color: '#64748b' },
  [RentalState.DISPUTED]: { label: 'Disputed', color: '#e11d48' },
};

export type Category = 'Textbooks' | 'Lab Equipment' | 'Electronics' | 'Furniture' | 'Other';
export type Urgency = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type OfferStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'WITHDRAWN';
