import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { loadStore, saveStore } from './store.ts';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  return envSecret && envSecret.length >= 16 ? envSecret : EPHEMERAL_FALLBACK_SECRET;
}

function getEnvPasscode(): string | null {
  const raw = process.env.TEACHER_PASSCODE?.trim();
  return raw && raw.length > 0 ? raw : null;
}

function sha256Buffer(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyScryptHash(passcode: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(passcode, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function verifyTeacherPasscode(passcode: string): boolean {
  const envPass = getEnvPasscode();
  if (envPass !== null) {
    return crypto.timingSafeEqual(sha256Buffer(passcode), sha256Buffer(envPass));
  }
  const store = loadStore();
  if (!store.teacherPasscodeHash) return false;
  return verifyScryptHash(passcode, store.teacherPasscodeHash);
}

export function getAuthConfigurationStatus(): {
  usesEnvPasscode: boolean;
  needsFirstRunSetup: boolean;
} {
  const envPass = getEnvPasscode();
  if (envPass !== null) {
    return { usesEnvPasscode: true, needsFirstRunSetup: false };
  }
  const store = loadStore();
  return {
    usesEnvPasscode: false,
    needsFirstRunSetup: !store.teacherPasscodeHash,
  };
}

export function claimFirstRunPasscode(passcode: string): { ok: boolean; error?: string } {
  if (getEnvPasscode() !== null) {
    return { ok: false, error: 'Teacher passcode is already configured via server environment.' };
  }
  const store = loadStore();
  if (store.teacherPasscodeHash) {
    return { ok: false, error: 'Teacher passcode has already been claimed.' };
  }
  store.teacherPasscodeHash = hashPasscode(passcode);
  saveStore(store);
  return { ok: true };
}

interface TokenPayload {
  role: 'teacher';
  iat: number;
  exp: number;
}

export function issueTeacherToken(): { token: string; expiresAtIso: string } {
  const now = Date.now();
  const exp = now + 12 * 60 * 60 * 1000; // 12 hours
  const payload: TokenPayload = { role: 'teacher', iat: now, exp };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return {
    token: `${encoded}.${sig}`,
    expiresAtIso: new Date(exp).toISOString(),
  };
}

export function verifyTeacherToken(token: string | undefined | null): boolean {
  if (!token || typeof token !== 'string') return false;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return false;

  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as Partial<TokenPayload>;
    if (payload.role !== 'teacher') return false;
    if (typeof payload.exp !== 'number' || Date.now() > payload.exp) return false;
    return true;
  } catch {
    return false;
  }
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice('Bearer '.length).trim();
}

export function requireTeacherAuth(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const token = extractBearerToken(req);
  if (!verifyTeacherToken(token)) {
    res.status(401).json({ error: 'Teacher authentication required.' });
    return;
  }
  next();
}
