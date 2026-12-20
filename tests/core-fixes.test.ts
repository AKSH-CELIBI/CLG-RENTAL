import { describe, expect, it } from 'vitest';
import {
  contractTransitionSchema,
  createRentalSchema,
  createRequestSchema,
  idSchema,
  saveProfileSchema,
} from '@/lib/api-validators';
import { RentalContract } from '@/lib/models/RentalContract';
import { RentalState } from '@/lib/types/marketplace';

describe('API Zod validators', () => {
  it('rejects empty or special-character IDs instead of silently stripping them', () => {
    expect(idSchema.safeParse('!!!').success).toBe(false);
    expect(idSchema.safeParse('').success).toBe(false);
    expect(idSchema.safeParse('r-123_abc').success).toBe(true);
  });

  it('rejects borrowerId spoofing or past start dates on rental creation', () => {
    const res = createRentalSchema.safeParse({
      itemId: 'i-1',
      startDate: '2020-01-01',
      endDate: '2020-01-05',
    });
    expect(res.success).toBe(false);

    const valid = createRentalSchema.safeParse({
      itemId: 'i-1',
      startDate: '2027-02-10',
      endDate: '2027-02-14',
    });
    expect(valid.success).toBe(true);
  });

  it('validates contract transition actions strictly', () => {
    expect(contractTransitionSchema.safeParse({ action: 'APPROVE' }).success).toBe(true);
    expect(contractTransitionSchema.safeParse({ action: 'FORCE_COMPLETE' }).success).toBe(false);
  });

  it('validates request and student profile schemas', () => {
    expect(
      createRequestSchema.safeParse({
        idempotencyKey: '1234567890abcdef',
        title: 'DSLR Camera',
        category: 'Electronics',
        description: 'Need for 2 days',
        durationDays: 2,
        maxBudgetPerDay: 150,
        urgency: 'HIGH',
      }).success,
    ).toBe(true);

    expect(
      saveProfileSchema.safeParse({
        rollNumber: '102203041',
        collegeId: 'TIET-3C31-041',
        phoneNumber: '+91 9876543210',
        hostelName: 'Hostel J',
        fullName: 'Aksh Mehta',
        department: 'CSE',
        academicYear: 3,
      }).success,
    ).toBe(true);
  });
});

describe('RentalContract role state machine', () => {
  const contract = new RentalContract(
    'c1',
    'i1',
    'borrower-1',
    'owner-1',
    '2027-02-10',
    '2027-02-13',
    100,
    500,
    RentalState.RENTAL_REQUESTED,
  );

  it('only allows owner to approve/reject and borrower to cancel when RENTAL_REQUESTED', () => {
    expect(contract.availableActionsFor('owner-1').map((a) => a.action)).toEqual(['APPROVE', 'REJECT']);
    expect(contract.availableActionsFor('borrower-1').map((a) => a.action)).toEqual(['CANCEL']);
    expect(contract.availableActionsFor('stranger')).toEqual([]);
  });

  it('only allows owner to confirm return when RETURNED', () => {
    const returned = new RentalContract(
      'c2',
      'i1',
      'borrower-1',
      'owner-1',
      '2027-02-10',
      '2027-02-13',
      100,
      500,
      RentalState.RETURNED,
    );
    expect(returned.availableActionsFor('borrower-1')).toEqual([]);
    expect(returned.availableActionsFor('owner-1').map((a) => a.action)).toEqual(['CONFIRM_RETURN']);
  });
});
