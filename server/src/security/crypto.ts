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
  username: string;
  name: string;
  role: UserRole;
}

/**
 * OWASP A07: Strictly pins HS256 to prevent 'alg: none' and key confusion attacks.
 */
export function signAccessToken(user: AuthUser, secret: string): string {
  const payload: JwtPayloadShape = {
    sub: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
  };
  return jwt.sign(payload, secret, {
    algorithm: 'HS256',
    expiresIn: '12h',
    issuer: 'sabor-de-barrio-pos',
  });
}

export function verifyAccessToken(token: string, secret: string): AuthUser | null {
  try {
    const decoded = jwt.verify(token, secret, {
      algorithms: ['HS256'],
      issuer: 'sabor-de-barrio-pos',
    }) as JwtPayloadShape;

    if (!decoded.sub || !decoded.username || (decoded.role !== 'ADMIN' && decoded.role !== 'CASHIER')) {
      return null;
    }

    return {
      id: decoded.sub,
      username: decoded.username,
      name: decoded.name,
      role: decoded.role,
    };
  } catch {
    return null;
  }
}
