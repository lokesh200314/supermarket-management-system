import crypto from 'crypto';

const LOCAL_TOKEN_PREFIX = 'local.';
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface LocalTokenPayload {
  userId: number;
  uid: string;
  email: string;
  iat: number;
  exp: number;
}

function getAuthSecret(): string {
  const configured = process.env.AUTH_SECRET || process.env.SESSION_SECRET;
  if (configured && configured.trim().length >= 16) {
    return configured.trim();
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_SECRET (min 16 chars) must be set in production.');
  }
  return 'fresh-mart-dev-auth-secret-change-in-prod';
}

/** Hash a plaintext password using scrypt with a random 16-byte salt. */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/** Verify a plaintext password against a stored `salt:hash` value in constant time. */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = crypto.scryptSync(password, salt, 64);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

/** Check whether a bearer token uses the local HMAC session format. */
export function isLocalAuthToken(token: string): boolean {
  return token.startsWith(LOCAL_TOKEN_PREFIX);
}

/** Sign a short-format HMAC-SHA256 bearer token for email/password sessions. */
export function createLocalAuthToken(user: {
  userId: number;
  uid: string;
  email: string;
}): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: LocalTokenPayload = {
    userId: user.userId,
    uid: user.uid,
    email: user.email,
    iat: now,
    exp: now + TOKEN_TTL_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString(
    'base64url'
  );
  const signature = crypto
    .createHmac('sha256', getAuthSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${LOCAL_TOKEN_PREFIX}${encodedPayload}.${signature}`;
}

/** Verify signature and expiration of a local bearer token. */
export function verifyLocalAuthToken(token: string): LocalTokenPayload | null {
  if (!isLocalAuthToken(token)) return null;
  const body = token.slice(LOCAL_TOKEN_PREFIX.length);
  const dotIdx = body.indexOf('.');
  if (dotIdx <= 0) return null;

  const encodedPayload = body.slice(0, dotIdx);
  const providedSig = body.slice(dotIdx + 1);
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(encodedPayload)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as LocalTokenPayload;
    if (
      !decoded ||
      typeof decoded.userId !== 'number' ||
      typeof decoded.uid !== 'string' ||
      typeof decoded.exp !== 'number'
    ) {
      return null;
    }
    if (decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}
