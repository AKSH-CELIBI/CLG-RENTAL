export enum RentalState {
  AVAILABLE = 'AVAILABLE',
  RENTAL_REQUESTED = 'RENTAL_REQUESTED',
  APPROVED = 'APPROVED',
  CURRENTLY_RENTED = 'CURRENTLY_RENTED',
  RETURNED = 'RETURNED',
  AVAILABLE_AGAIN = 'AVAILABLE_AGAIN',
}

export const RENTAL_STATE_ORDER: RentalState[] = [
  RentalState.AVAILABLE,
  RentalState.RENTAL_REQUESTED,
  RentalState.APPROVED,
  RentalState.CURRENTLY_RENTED,
  RentalState.RETURNED,
  RentalState.AVAILABLE_AGAIN,
];

export const STATE_META: Record<RentalState, { label: string; color: string }> = {
  [RentalState.AVAILABLE]: { label: 'Open', color: 'var(--state-available)' },
  [RentalState.RENTAL_REQUESTED]: { label: 'Pending', color: 'var(--state-pending)' },
  [RentalState.APPROVED]: { label: 'Accepted', color: 'var(--state-approved)' },
  [RentalState.CURRENTLY_RENTED]: { label: 'Active', color: 'var(--state-active)' },
  [RentalState.RETURNED]: { label: 'In-Check', color: 'var(--state-returned)' },
  [RentalState.AVAILABLE_AGAIN]: { label: 'Open', color: 'var(--state-available)' },
};

export type Category = 'Textbooks' | 'Lab Equipment' | 'Electronics' | 'Furniture' | 'Other';
export type Urgency = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
