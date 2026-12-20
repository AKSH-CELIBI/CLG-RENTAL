import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

const PREFIX = 'enc:v1';
const IV_BYTES = 12;

function resolveKey(keyMaterial?: string): Buffer {
  const raw = keyMaterial ?? process.env.PII_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error('PII_ENCRYPTION_KEY is not configured');
  }

  if (/^[0-9a-fA-F]{64}$/.test(raw.trim())) {
    return Buffer.from(raw.trim(), 'hex');
  }

  const b64 = Buffer.from(raw.trim(), 'base64');
  if (b64.length === 32) {
    return b64;
  }

  throw new Error('PII_ENCRYPTION_KEY must be a 32-byte base64 or 64-char hex key');
}

export function isPiiEncryptionConfigured(): boolean {
  try {
    resolveKey();
    return true;
  } catch {
    return false;
  }
}

/**
 * Encrypts sensitive PII using NIST SP 800-38D AES-256-GCM with per-record context AAD.
 */
export function encryptPii(plaintext: string, aadContext: string, keyOverride?: string): string {
  const key = resolveKey(keyOverride);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aadContext, 'utf8'));

  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${PREFIX}:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

/**
 * Decrypts an AES-256-GCM envelope and verifies its authentication tag and AAD context.
 */
export function decryptPii(envelope: string, aadContext: string, keyOverride?: string): string {
  const parts = envelope.split(':');
  if (parts.length !== 5 || `${parts[0]}:${parts[1]}` !== PREFIX) {
    throw new Error('Unsupported ciphertext envelope');
  }

  const key = resolveKey(keyOverride);
  const iv = Buffer.from(parts[2], 'base64');
  const tag = Buffer.from(parts[3], 'base64');
  const ciphertext = Buffer.from(parts[4], 'base64');

  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(aadContext, 'utf8'));
  decipher.setAuthTag(tag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Computes a keyed HMAC-SHA256 blind index for uniqueness checks without plaintext storage.
 */
export function hmacIdentifier(value: string, scope: string, keyOverride?: string): string {
  const key = resolveKey(keyOverride);
  const normalized = value.trim().toUpperCase();
  return createHmac('sha256', key).update(`${scope}:${normalized}`).digest('hex');
}

export function extractPhoneLast4(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length >= 4) return digits.slice(-4);
  return '0000';
}
