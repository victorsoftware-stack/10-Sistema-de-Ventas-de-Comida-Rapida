import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { AuthUser, UserRole } from '@sabor/shared';

const SCRYPT_KEYLEN = 64;
const SCRYPT_COST = 16384; // N=2^14

/**
 * OWASP A02: Password hashing using Node's native scrypt with random 16-byte salt.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, { N: SCRYPT_COST }).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

/**
 * Constant-time verification preventing timing side-channel attacks.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, { N: SCRYPT_COST });
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, original);
}

interface JwtPayloadShape {
  sub: string;
  jti: string;
  exp?: number;
  username: string;
  name: string;
  role: UserRole;
  must_change_password?: boolean;
}

export interface VerifiedSession {
  user: AuthUser;
  jti: string;
  expiresAt: string;
}

/**
 * OWASP A07: Strictly pins HS256 with unique jti for server-side logout revocation.
 */
export function signAccessToken(user: AuthUser, secret: string): string {
  const jti = crypto.randomUUID();
  const payload: JwtPayloadShape = {
    sub: user.id,
    jti,
    username: user.username,
    name: user.name,
    role: user.role,
    must_change_password: Boolean(user.must_change_password),
  };
  return jwt.sign(payload, secret, {
    algorithm: 'HS256',
    expiresIn: '12h',
    issuer: 'sabor-de-barrio-pos',
  });
}

export function verifyAccessTokenDetailed(token: string, secret: string): VerifiedSession | null {
  try {
    const decoded = jwt.verify(token, secret, {
      algorithms: ['HS256'],
      issuer: 'sabor-de-barrio-pos',
    }) as JwtPayloadShape;

    if (!decoded.sub || !decoded.jti || !decoded.username || (decoded.role !== 'ADMIN' && decoded.role !== 'CASHIER')) {
      return null;
    }

    const expiresAt = decoded.exp
      ? new Date(decoded.exp * 1000).toISOString()
      : new Date(Date.now() + 12 * 3600 * 1000).toISOString();

    return {
      jti: decoded.jti,
      expiresAt,
      user: {
        id: decoded.sub,
        username: decoded.username,
        name: decoded.name,
        role: decoded.role,
        must_change_password: Boolean(decoded.must_change_password),
      },
    };
  } catch {
    return null;
  }
}

export function verifyAccessToken(token: string, secret: string): AuthUser | null {
  return verifyAccessTokenDetailed(token, secret)?.user ?? null;
}
