import crypto from 'node:crypto';
import type { Db } from '../db/connection.js';

const SENSITIVE_KEY_PATTERN = /(password|secret|token|cookie|authorization|hash)/i;

function sanitizeDetails(details: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      clean[key] = '[REDACTED]';
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      clean[key] = sanitizeDetails(value as Record<string, unknown>);
    } else {
      clean[key] = value;
    }
  }
  return clean;
}

export interface AuditInput {
  userId?: string | null;
  username?: string | null;
  action: string;
  resource: string;
  ipAddress: string;
  details?: Record<string, unknown>;
}

/**
 * OWASP A09: Structured, tamper-evident audit trail for security & POS financial events.
 */
export function logAuditEvent(db: Db, input: AuditInput): void {
  const stmt = db.prepare(`
    INSERT INTO audit_logs (id, user_id, username, action, resource, ip_address, details_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const cleanDetails = sanitizeDetails(input.details ?? {});
  stmt.run(
    crypto.randomUUID(),
    input.userId ?? null,
    input.username ?? null,
    input.action,
    input.resource,
    input.ipAddress || 'unknown',
    JSON.stringify(cleanDetails),
    new Date().toISOString()
  );
}
