import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import type { ApiErrorBody } from '@/lib/types/api';

export const CATEGORIES = ['Textbooks', 'Lab Equipment', 'Electronics', 'Furniture', 'Other'] as const;
export const URGENCIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export const CONTRACT_ACTIONS = [
  'APPROVE',
  'REJECT',
  'CANCEL',
  'START_RENTAL',
  'INITIATE_RETURN',
  'CONFIRM_RETURN',
] as const;

export const idSchema = z
  .string()
  .trim()
  .min(1, 'ID is required')
  .max(80, 'ID is too long')
  .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid ID format');

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
  .refine((val) => {
    const parsed = new Date(`${val}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(val);
  }, 'Invalid calendar date');

export const paginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(25),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});

export const createRequestSchema = z.object({
  idempotencyKey: z.string().trim().min(16).max(100),
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(200),
  category: z.enum(CATEGORIES),
  description: z.string().trim().max(2000).default(''),
  durationDays: z.number().int().min(1).max(365),
  maxBudgetPerDay: z.number().finite().min(0).max(100_000),
  urgency: z.enum(URGENCIES),
});

export const createItemSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(200),
  category: z.enum(CATEGORIES),
  dailyRate: z.number().finite().min(0).max(100_000),
  securityDeposit: z.number().finite().min(0).max(500_000),
  replacementCost: z.number().finite().min(1).max(2_000_000),
  isRentToOwnAvailable: z.boolean().default(false),
});

export const createRentalSchema = z
  .object({
    itemId: idSchema,
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    requestId: idSchema.optional(),
  })
  .refine((data) => data.endDate > data.startDate, {
    message: 'endDate must be after startDate',
    path: ['endDate'],
  })
  .refine(
    (data) => {
      const today = new Date().toISOString().slice(0, 10);
      return data.startDate >= today;
    },
    {
      message: 'startDate cannot be in the past',
      path: ['startDate'],
    },
  )
  .refine(
    (data) => {
      const days = Math.round((Date.parse(data.endDate) - Date.parse(data.startDate)) / 86_400_000);
      return days <= 180;
    },
    {
      message: 'Rental duration cannot exceed 180 days',
      path: ['endDate'],
    },
  );

export const contractTransitionSchema = z.object({
  action: z.enum(CONTRACT_ACTIONS),
  reason: z.string().trim().max(500).optional(),
});

export const createOfferSchema = z.object({
  requestId: idSchema,
  itemId: idSchema,
  proposedDailyRate: z.number().finite().min(0).max(100_000),
  message: z.string().trim().max(500).default(''),
});

export const acceptOfferSchema = z
  .object({
    startDate: isoDateSchema,
    endDate: isoDateSchema,
  })
  .refine((data) => data.endDate > data.startDate, {
    message: 'endDate must be after startDate',
    path: ['endDate'],
  })
  .refine((data) => data.startDate >= new Date().toISOString().slice(0, 10), {
    message: 'startDate cannot be in the past',
    path: ['startDate'],
  });

export const saveProfileSchema = z.object({
  rollNumber: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9_-]+$/, 'Roll number may only contain letters, digits, - and _'),
  collegeId: z.string().trim().min(2).max(80),
  phoneNumber: z
    .string()
    .trim()
    .regex(/^[+]?[0-9\s-]{7,20}$/, 'Enter a valid phone number'),
  hostelName: z.string().trim().min(2).max(120),
  fullName: z.string().trim().min(2).max(120),
  department: z.string().trim().min(2).max(80).default('General'),
  academicYear: z.coerce.number().int().min(1).max(8).default(1),
});

export const sendOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid institutional email').max(254),
});

export const verifyOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid institutional email').max(254),
  token: z
    .string()
    .trim()
    .regex(/^\d{6,8}$/, 'Enter the 6-digit OTP sent to your email'),
});

export const createPaymentOrderSchema = z.object({
  contractId: idSchema,
  idempotencyKey: z.string().trim().min(16).max(100),
});

export const createRefundSchema = z.object({
  orderId: z.string().uuid('Valid payment order UUID is required'),
  refundRentalPaise: z.number().int().min(0).max(50_000_000),
  refundDepositPaise: z.number().int().min(0).max(50_000_000),
  idempotencyKey: z.string().trim().min(16).max(100),
  reason: z.string().trim().min(3).max(200),
});

export const DISPUTE_CATEGORIES = ['DAMAGE', 'NO_SHOW', 'LATE_RETURN', 'WRONG_ITEM', 'PAYMENT', 'OTHER'] as const;
export const DISPUTE_RESOLUTIONS = ['RESOLVED_OWNER', 'RESOLVED_BORROWER', 'DISMISSED'] as const;

export const sendMessageSchema = z.object({
  body: z.string().trim().min(1, 'Message cannot be empty').max(1000, 'Message is too long'),
});

export const createDisputeSchema = z.object({
  contractId: idSchema,
  category: z.enum(DISPUTE_CATEGORIES),
  description: z.string().trim().min(10, 'Describe the issue in at least 10 characters').max(1500),
});

export const resolveDisputeSchema = z.object({
  status: z.enum(DISPUTE_RESOLUTIONS),
  resolutionNotes: z.string().trim().min(5, 'Resolution notes required').max(1000),
});

export const markNotificationsReadSchema = z.object({
  notificationId: z.string().uuid().optional(),
  markAll: z.boolean().optional(),
});

export const submitReviewSchema = z.object({
  contractId: idSchema,
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).default(''),
});

export function apiOk<T>(data: T, status = 200, headers?: HeadersInit) {
  return NextResponse.json(data, { status, headers });
}

export function apiError(message: string, status: number, code?: string, details?: Record<string, string[]>) {
  const body: ApiErrorBody = { error: message };
  if (code) body.code = code;
  if (details) body.details = details;
  return NextResponse.json(body, { status });
}

export async function parseJsonBody<T>(
  req: NextRequest,
  schema: z.ZodType<T>,
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse<ApiErrorBody> }> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return { ok: false, response: apiError('Invalid JSON body', 400, 'INVALID_JSON') };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.') || '_root';
      fieldErrors[key] = fieldErrors[key] || [];
      fieldErrors[key].push(issue.message);
    }
    return {
      ok: false,
      response: apiError(parsed.error.issues[0]?.message || 'Validation failed', 400, 'VALIDATION_ERROR', fieldErrors),
    };
  }

  return { ok: true, data: parsed.data };
}

export function verifySameOrigin(req: NextRequest): boolean {
  const fetchSite = req.headers.get('sec-fetch-site');
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'same-site' && fetchSite !== 'none') {
    return false;
  }

  const host = req.headers.get('host');
  const origin = req.headers.get('origin');
  if (origin) {
    if (!host) return false;
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }

  const referer = req.headers.get('referer');
  if (referer) {
    if (!host) return false;
    try {
      return new URL(referer).host === host;
    } catch {
      return false;
    }
  }

  return true;
}

export function mapPostgresError(err: { code?: string; message?: string }, fallbackMessage: string) {
  switch (err.code) {
    case '28000':
      return apiError(err.message || 'Authentication required', 401, 'UNAUTHORIZED');
    case '42501':
      return apiError(err.message || 'Forbidden', 403, 'FORBIDDEN');
    case 'P0002':
      return apiError(err.message || 'Resource not found', 404, 'NOT_FOUND');
    case '22023':
      return apiError(err.message || 'Invalid input', 400, 'BAD_REQUEST');
    case '23505':
      return apiError(err.message || 'Conflict with existing record', 409, 'CONFLICT');
    case '23P01':
      return apiError('Item is already booked for overlapping dates', 409, 'DATE_CONFLICT');
    case 'P0001':
      return apiError(err.message || 'State conflict', 409, 'STATE_CONFLICT');
    default:
      return apiError(fallbackMessage, 500, 'INTERNAL_ERROR');
  }
}
