import { describe, expect, it } from 'vitest';
import {
  createDisputeSchema,
  markNotificationsReadSchema,
  resolveDisputeSchema,
  sendMessageSchema,
  submitReviewSchema,
} from '@/lib/api-validators';

describe('Launch feature Zod schemas', () => {
  it('validates chat message body bounds', () => {
    expect(sendMessageSchema.safeParse({ body: '' }).success).toBe(false);
    expect(sendMessageSchema.safeParse({ body: 'Meet outside COS at 5 PM?' }).success).toBe(true);
  });

  it('validates dispute creation and admin resolution schemas', () => {
    expect(
      createDisputeSchema.safeParse({
        contractId: 'c-123',
        category: 'DAMAGE',
        description: 'Lens filter cracked on return',
      }).success,
    ).toBe(true);

    expect(
      createDisputeSchema.safeParse({
        contractId: 'c-123',
        category: 'DAMAGE',
        description: 'too short',
      }).success,
    ).toBe(false);

    expect(
      resolveDisputeSchema.safeParse({
        status: 'RESOLVED_OWNER',
        resolutionNotes: 'Confirmed lens damage; deposit retained.',
      }).success,
    ).toBe(true);
  });

  it('validates review ratings (1-5) and notification read schema', () => {
    expect(submitReviewSchema.safeParse({ contractId: 'c-123', rating: 5, comment: 'Smooth handover!' }).success).toBe(true);
    expect(submitReviewSchema.safeParse({ contractId: 'c-123', rating: 6, comment: '' }).success).toBe(false);
    expect(markNotificationsReadSchema.safeParse({ markAll: true }).success).toBe(true);
  });
});
