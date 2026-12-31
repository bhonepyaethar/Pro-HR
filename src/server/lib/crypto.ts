import crypto from 'node:crypto';
import type { UserRole } from '../../shared/types.ts';

export interface AuthTokenPayload {
  userId: string;
  employeeId: string;
  email: string;
  role: UserRole;
  exp: number; // Unix seconds
}

// Secrets come strictly from server env; in-memory CSPRNG fallbacks keep preview runnable without hardcoded literals.
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const FIELD_KEY_HEX = process.env.FIELD_ENCRYPTION_KEY?.trim() ?? '';
const FIELD_KEY: Buffer =
  /^[0-9a-fA-F]{64}$/.test(FIELD_KEY_HEX)
    ? Buffer.from(FIELD_KEY_HEX, 'hex')
    : crypto.createHash('sha256').update(SESSION_SECRET).digest();

const TOKEN_TTL_SECONDS = 60 * 60 * 8; // 8 hours
const SCRYPT_KEYLEN = 64;

/**
 * Hashes a plaintext password with a random 16-byte salt using Node's scrypt KDF.
 */
export async function hashPassword(plainPassword: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(plainPassword, salt, SCRYPT_KEYLEN, { N: 16384, r: 8, p: 1 }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `scrypt:${salt}:${derived.toString('hex')}`;
}

/**
 * Constant-time password verification against a stored scrypt hash.
 */
export async function verifyPassword(
  plainPassword: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;

  const expected = Buffer.from(hashHex, 'hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(plainPassword, salt, expected.length, { N: 16384, r: 8, p: 1 }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });

  if (expected.length !== derived.length) return false;
  return crypto.timingSafeEqual(expected, derived);
}

/**
 * Encrypts sensitive PII strings using AES-256-GCM (IV + AuthTag + Ciphertext).
 */
export function encryptField(plainText: string | null | undefined): string | null {
  if (!plainText) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', FIELD_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `gcm:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

/**
 * Decrypts values previously encrypted with encryptField.
 */
export function decryptField(payload: string | null | undefined): string | null {
  if (!payload) return null;
  if (!payload.startsWith('gcm:')) return payload;
  const parts = payload.split(':');
  if (parts.length !== 4) return null;
  try {
    const iv = Buffer.from(parts[1], 'base64');
    const authTag = Buffer.from(parts[2], 'base64');
    const ciphertext = Buffer.from(parts[3], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', FIELD_KEY, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

/**
 * Issues a compact HMAC-SHA256 signed access token (header.payload.signature).
 */
export function signAccessToken(input: Omit<AuthTokenPayload, 'exp'>): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload: AuthTokenPayload = {
    ...input,
    exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const data = `${header}.${encodedPayload}`;
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

/**
 * Verifies signature and expiration of an HMAC-SHA256 signed access token.
 */
export function verifyAccessToken(token: string): AuthTokenPayload {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed token');
  }
  const [header, encodedPayload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${header}.${encodedPayload}`)
    .digest();
  const actualSig = Buffer.from(sig, 'base64url');

  if (
    expectedSig.length !== actualSig.length ||
    !crypto.timingSafeEqual(expectedSig, actualSig)
  ) {
    throw new Error('Invalid token signature');
  }

  const parsed = JSON.parse(base64UrlDecode(encodedPayload)) as Partial<AuthTokenPayload>;
  if (
    typeof parsed.userId !== 'string' ||
    typeof parsed.employeeId !== 'string' ||
    typeof parsed.email !== 'string' ||
    (parsed.role !== 'ADMIN' && parsed.role !== 'MANAGER' && parsed.role !== 'EMPLOYEE') ||
    typeof parsed.exp !== 'number'
  ) {
    throw new Error('Invalid token claims');
  }

  if (parsed.exp <= Math.floor(Date.now() / 1000)) {
    throw new Error('Token expired');
  }

  return parsed as AuthTokenPayload;
}
