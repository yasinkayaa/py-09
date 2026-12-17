import type { LeaderboardEntry, UserProfile } from '../types/game';

let memoryBearerToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryBearerToken = token;
}

function buildHeaders(hasJsonBody = false): HeadersInit {
  const headers: Record<string, string> = {};
  if (hasJsonBody) headers['Content-Type'] = 'application/json';
  if (memoryBearerToken) headers['Authorization'] = `Bearer ${memoryBearerToken}`;
  return headers;
}

export async function fetchCurrentUser(): Promise<UserProfile | null> {
  const res = await fetch('/api/auth/me', {
    credentials: 'include',
    headers: buildHeaders(false),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { user: UserProfile | null };
  return data.user ?? null;
}

export async function registerUser(payload: {
  email: string;
  password: string;
  username: string;
}): Promise<UserProfile> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    credentials: 'include',
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as { user?: UserProfile; token?: string; error?: string };
  if (!res.ok || !data.user) {
    throw new Error(data.error || 'Kayıt işlemi başarısız oldu.');
  }
  if (data.token) setAuthToken(data.token);
  return data.user;
}

export async function loginUser(payload: {
  email: string;
  password: string;
}): Promise<UserProfile> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as { user?: UserProfile; token?: string; error?: string };
  if (!res.ok || !data.user) {
    throw new Error(data.error || 'Giriş yapılamadı.');
  }
  if (data.token) setAuthToken(data.token);
  return data.user;
}

export async function logoutUser(): Promise<void> {
  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'include',
    headers: buildHeaders(false),
  });
  setAuthToken(null);
}

export async function submitGameScore(payload: {
  score: number;
  levelsCompleted: number;
  tasksSolved: number;
  dronesDefeated: number;
  accuracy: number;
  playTimeSec: number;
  unlockedBadges: string[];
}): Promise<{ user: UserProfile; entry: LeaderboardEntry }> {
  const res = await fetch('/api/scores', {
    method: 'POST',
    credentials: 'include',
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    user?: UserProfile;
    entry?: LeaderboardEntry;
    error?: string;
  };
  if (!res.ok || !data.user || !data.entry) {
    throw new Error(data.error || 'Skor kaydedilemedi.');
  }
  return { user: data.user, entry: data.entry };
}

export async function fetchLeaderboard(filter: 'all' | 'masters' = 'all'): Promise<LeaderboardEntry[]> {
  const res = await fetch(`/api/leaderboard?filter=${filter}`, {
    credentials: 'include',
  });
  if (!res.ok) throw new Error('Liderlik tablosu alınamadı.');
  const data = (await res.json()) as { entries: LeaderboardEntry[] };
  return data.entries || [];
}
