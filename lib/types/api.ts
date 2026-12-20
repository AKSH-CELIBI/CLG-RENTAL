import type { Category, OfferStatus, RentalState, Urgency } from './marketplace';

export interface ApiErrorBody {
  error: string;
  code?: string;
  details?: Record<string, string[]>;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface MarketplaceRequestDTO {
  id: string;
  requesterId: string;
  requesterName?: string;
  requesterVerified?: boolean;
  institutionId: string;
  title: string;
  category: Category;
  description: string;
  durationDays: number;
  maxBudgetPerDay: number;
  urgency: Urgency;
  createdAt: string;
  offersCount: number;
}

export interface RentalItemDTO {
  id: string;
  ownerId: string;
  ownerName?: string;
  ownerVerified?: boolean;
  institutionId: string;
  title: string;
  category: Category;
  dailyRate: number;
  securityDeposit: number;
  replacementCost: number;
  isRentToOwnAvailable: boolean;
  currentState: RentalState;
}

export interface RentalContractDTO {
  id: string;
  itemId: string;
  itemTitle?: string;
  borrowerId: string;
  borrowerName?: string;
  ownerId: string;
  ownerName?: string;
  institutionId: string;
  requestId: string | null;
  startDate: string;
  endDate: string;
  agreedDailyRate: number;
  depositAmount: number;
  state: RentalState;
  eSignatureHash: string;
  rejectedReason: string | null;
}

export interface RentalOfferDTO {
  id: string;
  requestId: string;
  itemId: string;
  itemTitle?: string;
  ownerId: string;
  ownerName?: string;
  proposedDailyRate: number;
  message: string;
  status: OfferStatus;
  createdAt: string;
}

export interface CampusUserCardDTO {
  id: string;
  institutionId: string;
  name: string;
  department: string;
  academicYear: number;
  isVerified: boolean;
  trustScore: number;
}

export interface StudentProfileDTO {
  rollNumber: string;
  collegeId: string;
  institutionId: string;
  phoneNumber: string;
  hostelName: string;
  fullName: string;
  department: string;
  academicYear: number;
  email: string;
  isVerified: boolean;
  role: 'STUDENT' | 'ADMIN';
  marketplaceUserId: string | null;
}

export interface ContractMessageDTO {
  id: string;
  contractId: string;
  senderId: string;
  senderName?: string;
  body: string;
  createdAt: string;
}

export interface CounterpartyContactDTO {
  unlocked: boolean;
  name: string;
  hostelName?: string;
  phoneNumber?: string;
}

export interface DisputeDTO {
  id: string;
  contractId: string;
  reporterId: string;
  category: 'DAMAGE' | 'NO_SHOW' | 'LATE_RETURN' | 'WRONG_ITEM' | 'PAYMENT' | 'OTHER';
  description: string;
  status: 'OPEN' | 'UNDER_REVIEW' | 'RESOLVED_OWNER' | 'RESOLVED_BORROWER' | 'DISMISSED';
  resolutionNotes: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface NotificationDTO {
  id: string;
  type: 'OFFER_RECEIVED' | 'CONTRACT_UPDATE' | 'NEW_MESSAGE' | 'DISPUTE_UPDATE' | 'REVIEW_RECEIVED';
  title: string;
  body: string;
  link: string;
  isRead: boolean;
  createdAt: string;
}

export interface ReviewDTO {
  id: string;
  contractId: string;
  reviewerId: string;
  revieweeId: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface AnalyticsSnapshotDTO {
  demandByCategory: Record<string, number>;
  activeContracts: number;
  verifiedUserRate: number;
  estimatedSavingsVsBuying: number;
  itemsKeptInCirculation: number;
  estimatedEwasteAvoidedKg: number;
  systemSummary: string;
}
