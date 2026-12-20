import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { decryptPii, encryptPii, extractPhoneLast4, hmacIdentifier } from '@/lib/security/pii-crypto';
import { sendOtpSchema, verifyOtpSchema, verifySameOrigin } from '@/lib/api-validators';

const TEST_KEY_HEX = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

describe('AES-256-GCM PII encryption', () => {
  it('encrypts and decrypts PII with matching AAD context', () => {
    const aad = 'student_profiles:user-1:phone';
    const ciphertext = encryptPii('+91 9876543210', aad, TEST_KEY_HEX);
    expect(ciphertext.startsWith('enc:v1:')).toBe(true);
    expect(ciphertext).not.toContain('9876543210');
    expect(decryptPii(ciphertext, aad, TEST_KEY_HEX)).toBe('+91 9876543210');
  });

  it('rejects decryption with wrong AAD context (prevents ciphertext transplant)', () => {
    const ciphertext = encryptPii('TIET-3C31-041', 'student_profiles:user-1:college_id', TEST_KEY_HEX);
    expect(() => decryptPii(ciphertext, 'student_profiles:user-2:college_id', TEST_KEY_HEX)).toThrow();
  });

  it('rejects tampered ciphertext envelopes', () => {
    const ciphertext = encryptPii('9876543210', 'student_profiles:user-1:phone', TEST_KEY_HEX);
    const parts = ciphertext.split(':');
    parts[4] = Buffer.from('tampered').toString('base64');
    expect(() => decryptPii(parts.join(':'), 'student_profiles:user-1:phone', TEST_KEY_HEX)).toThrow();
  });

  it('computes deterministic normalized HMAC blind index and last4', () => {
    expect(hmacIdentifier(' tiet-3c31-041 ', 'college_id', TEST_KEY_HEX)).toBe(
      hmacIdentifier('TIET-3C31-041', 'college_id', TEST_KEY_HEX),
    );
    expect(extractPhoneLast4('+91 98765-43210')).toBe('3210');
  });
});

describe('CSRF and OTP schemas', () => {
  it('blocks cross-site and mismatched Origin requests', () => {
    const badOrigin = new NextRequest('https://clg-rental.vercel.app/api/requests', {
      method: 'POST',
      headers: {
        host: 'clg-rental.vercel.app',
        origin: 'https://evil.example',
      },
    });
    expect(verifySameOrigin(badOrigin)).toBe(false);

    const badFetchSite = new NextRequest('https://clg-rental.vercel.app/api/requests', {
      method: 'POST',
      headers: {
        host: 'clg-rental.vercel.app',
        'sec-fetch-site': 'cross-site',
      },
    });
    expect(verifySameOrigin(badFetchSite)).toBe(false);

    const goodOrigin = new NextRequest('https://clg-rental.vercel.app/api/requests', {
      method: 'POST',
      headers: {
        host: 'clg-rental.vercel.app',
        origin: 'https://clg-rental.vercel.app',
        'sec-fetch-site': 'same-origin',
      },
    });
    expect(verifySameOrigin(goodOrigin)).toBe(true);
  });

  it('validates OTP email and token schemas', () => {
    expect(sendOtpSchema.safeParse({ email: 'Student@THAPAR.edu' }).success).toBe(true);
    expect(verifyOtpSchema.safeParse({ email: 'student@thapar.edu', token: '123456' }).success).toBe(true);
    expect(verifyOtpSchema.safeParse({ email: 'student@thapar.edu', token: 'abc' }).success).toBe(false);
  });
});
