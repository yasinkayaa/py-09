import crypto from 'node:crypto';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

export interface ServerSessionEntry {
  userId: string;
  supabaseAccessToken?: string;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __py09Sessions?: Map<string, ServerSessionEntry>;
};

const sessions = (globalStore.__py09Sessions ??= new Map());

export const SESSION_COOKIE_NAME = 'py09_session';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'];
  if (!raw || raw === 'MY_APP_URL') {
    return 'http://localhost:3000';
  }
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(
  originHeader: string | undefined,
  forwardedHost?: string | string[],
  hostHeader?: string,
): boolean {
  if (!originHeader) return false;
  const expected = getExpectedOrigin();
  if (originHeader === expected) return true;

  const hostValue = Array.isArray(forwardedHost)
    ? forwardedHost[0]
    : forwardedHost || hostHeader;
  if (hostValue) {
    if (originHeader === `https://${hostValue}` || originHeader === `http://${hostValue}`) {
      return true;
    }
  }
  return false;
}

export function createServerSession(
  userId: string,
  extra?: { supabaseAccessToken?: string },
): string {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }

  const sessionId = crypto.randomBytes(32).toString('hex');
  sessions.set(sessionId, {
    userId,
    supabaseAccessToken: extra?.supabaseAccessToken,
    expiresAt: now + SESSION_TTL_MS,
  });
  return sessionId;
}

export function getServerSession(sessionId: string | undefined): ServerSessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteServerSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}
