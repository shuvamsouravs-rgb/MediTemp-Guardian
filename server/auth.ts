import crypto from 'crypto';
import type express from 'express';
import { UserRole, isAuthorityRole } from '../shared/safety.js';

export interface AuthSession {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  organizationId: string;
  exp: number;
}

// Ephemeral fallback secret when SESSION_SECRET env var is unset (never stored in files or .env.example)
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_SESSION_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function signSessionToken(payload: Omit<AuthSession, 'exp'>, ttlMs = 12 * 3600_000): string {
  const fullPayload: AuthSession = {
    ...payload,
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | null | undefined): AuthSession | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(encoded)
      .digest('base64url');

    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as AuthSession;
    if (!parsed || !parsed.userId || !parsed.role || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function extractBearerToken(req: express.Request): string | null {
  const auth = req.header('authorization');
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return null;
}

export function requireAuth(req: express.Request, res: express.Response): AuthSession | null {
  const token = extractBearerToken(req);
  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
    return null;
  }
  return session;
}

export function requireAuthority(req: express.Request, res: express.Response): AuthSession | null {
  const session = requireAuth(req, res);
  if (!session) return null;
  if (!isAuthorityRole(session.role)) {
    res.status(403).json({ error: 'Organization Authority or Admin access required for this action.' });
    return null;
  }
  return session;
}

export function requireAdmin(req: express.Request, res: express.Response): AuthSession | null {
  const session = requireAuth(req, res);
  if (!session) return null;
  if (session.role !== 'admin') {
    res.status(403).json({ error: 'Organization Administrator privileges required.' });
    return null;
  }
  return session;
}
