import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { LeaderboardEntry, UserProfile } from '../types/game';

let memoryBearerToken: string | null = null;
let supabaseBrowserClient: SupabaseClient | null | undefined;

// Local fallback storage keys used only when deploying static Vite without VITE_SUPABASE_* or Express API
const LS_USERS_KEY = 'py09_static_users_v1';
const LS_SCORES_KEY = 'py09_static_scores_v1';
const LS_SESSION_UID_KEY = 'py09_static_uid_v1';

interface StaticUserRecord {
  id: string;
  email: string;
  username: string;
  passwordHash: string;
  bestScore: number;
  levelsCompleted: number;
  tasksSolved: number;
  dronesDefeated: number;
  unlockedBadges: string[];
}

export function setAuthToken(token: string | null): void {
  memoryBearerToken = token;
}

function getSupabaseClient(): SupabaseClient | null {
  if (supabaseBrowserClient !== undefined) return supabaseBrowserClient;
  const url = (import.meta.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey) {
    supabaseBrowserClient = null;
    return null;
  }
  supabaseBrowserClient = createClient(url, anonKey);
  return supabaseBrowserClient;
}

function buildHeaders(hasJsonBody = false): HeadersInit {
  const headers: Record<string, string> = {};
  if (hasJsonBody) headers['Content-Type'] = 'application/json';
  if (memoryBearerToken) headers['Authorization'] = `Bearer ${memoryBearerToken}`;
  return headers;
}

async function hashClientPassword(password: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const hashBuf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function readStaticUsers(): StaticUserRecord[] {
  try {
    const raw = localStorage.getItem(LS_USERS_KEY);
    return raw ? (JSON.parse(raw) as StaticUserRecord[]) : [];
  } catch {
    return [];
  }
}

function writeStaticUsers(users: StaticUserRecord[]): void {
  localStorage.setItem(LS_USERS_KEY, JSON.stringify(users));
}

function readStaticScores(): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(LS_SCORES_KEY);
    return raw ? (JSON.parse(raw) as LeaderboardEntry[]) : [];
  } catch {
    return [];
  }
}

function writeStaticScores(scores: LeaderboardEntry[]): void {
  localStorage.setItem(LS_SCORES_KEY, JSON.stringify(scores));
}

function staticRecordToProfile(u: StaticUserRecord): UserProfile {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    bestScore: u.bestScore,
    levelsCompleted: u.levelsCompleted,
    tasksSolved: u.tasksSolved,
    dronesDefeated: u.dronesDefeated,
    unlockedBadges: Array.from(new Set(u.unlockedBadges)),
  };
}

async function fetchSupabaseProfile(sb: SupabaseClient, userId: string): Promise<UserProfile | null> {
  const { data: profile } = await sb
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (!profile) return null;

  const { data: badges } = await sb
    .from('user_badges')
    .select('badge_id')
    .eq('user_id', userId);

  return {
    id: String(profile.id),
    email: String(profile.email),
    username: String(profile.username),
    bestScore: Number(profile.best_score || 0),
    levelsCompleted: Number(profile.levels_completed || 0),
    tasksSolved: Number(profile.tasks_solved || 0),
    dronesDefeated: Number(profile.drones_defeated || 0),
    unlockedBadges: (badges || []).map((b) => String(b.badge_id)),
  };
}

async function tryApiFetch(path: string, init?: RequestInit): Promise<Response | null> {
  try {
    const res = await fetch(path, init);
    const contentType = res.headers.get('content-type') || '';
    // On static Vercel hosting without Express /api, SPA rewrites return HTML (200) or 404
    if (!contentType.includes('application/json')) return null;
    return res;
  } catch {
    return null;
  }
}

export async function fetchCurrentUser(): Promise<UserProfile | null> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data } = await sb.auth.getUser();
    if (!data.user) return null;
    return fetchSupabaseProfile(sb, data.user.id);
  }

  const res = await tryApiFetch('/api/auth/me', {
    credentials: 'include',
    headers: buildHeaders(false),
  });
  if (res) {
    if (!res.ok) return null;
    const data = (await res.json()) as { user: UserProfile | null };
    return data.user ?? null;
  }

  const uid = localStorage.getItem(LS_SESSION_UID_KEY);
  if (!uid) return null;
  const user = readStaticUsers().find((u) => u.id === uid);
  return user ? staticRecordToProfile(user) : null;
}

export async function registerUser(payload: {
  email: string;
  password: string;
  username: string;
}): Promise<UserProfile> {
  const email = payload.email.trim().toLowerCase();
  const username = payload.username.trim();
  const sb = getSupabaseClient();

  if (sb) {
    const { data, error } = await sb.auth.signUp({
      email,
      password: payload.password,
      options: { data: { username } },
    });
    if (error || !data.user) {
      throw new Error(error?.message || 'Kayıt işlemi başarısız oldu.');
    }

    await sb.from('profiles').upsert(
      {
        id: data.user.id,
        email,
        username,
        best_score: 0,
        levels_completed: 0,
        tasks_solved: 0,
        drones_defeated: 0,
      },
      { onConflict: 'id' },
    );

    return {
      id: data.user.id,
      email,
      username,
      bestScore: 0,
      levelsCompleted: 0,
      tasksSolved: 0,
      dronesDefeated: 0,
      unlockedBadges: [],
    };
  }

  const res = await tryApiFetch('/api/auth/register', {
    method: 'POST',
    credentials: 'include',
    headers: buildHeaders(true),
    body: JSON.stringify({ email, password: payload.password, username }),
  });
  if (res) {
    const data = (await res.json()) as { user?: UserProfile; token?: string; error?: string };
    if (!res.ok || !data.user) {
      throw new Error(data.error || 'Kayıt işlemi başarısız oldu.');
    }
    if (data.token) setAuthToken(data.token);
    return data.user;
  }

  const users = readStaticUsers();
  if (users.some((u) => u.email === email)) {
    throw new Error('Bu e-posta adresi ile zaten bir hesap kayıtlı.');
  }
  const id = crypto.randomUUID();
  const passwordHash = await hashClientPassword(payload.password, id);
  const created: StaticUserRecord = {
    id,
    email,
    username,
    passwordHash,
    bestScore: 0,
    levelsCompleted: 0,
    tasksSolved: 0,
    dronesDefeated: 0,
    unlockedBadges: [],
  };
  users.push(created);
  writeStaticUsers(users);
  localStorage.setItem(LS_SESSION_UID_KEY, id);
  return staticRecordToProfile(created);
}

export async function loginUser(payload: {
  email: string;
  password: string;
}): Promise<UserProfile> {
  const email = payload.email.trim().toLowerCase();
  const sb = getSupabaseClient();

  if (sb) {
    const { data, error } = await sb.auth.signInWithPassword({
      email,
      password: payload.password,
    });
    if (error || !data.user) {
      throw new Error('E-posta veya parola hatalı.');
    }
    const existing = await fetchSupabaseProfile(sb, data.user.id);
    if (existing) return existing;

    const fallbackName =
      (data.user.user_metadata?.['username'] as string | undefined) ||
      email.split('@')[0] ||
      'Ajan';
    await sb.from('profiles').upsert(
      { id: data.user.id, email, username: fallbackName },
      { onConflict: 'id' },
    );
    return {
      id: data.user.id,
      email,
      username: fallbackName,
      bestScore: 0,
      levelsCompleted: 0,
      tasksSolved: 0,
      dronesDefeated: 0,
      unlockedBadges: [],
    };
  }

  const res = await tryApiFetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: buildHeaders(true),
    body: JSON.stringify({ email, password: payload.password }),
  });
  if (res) {
    const data = (await res.json()) as { user?: UserProfile; token?: string; error?: string };
    if (!res.ok || !data.user) {
      throw new Error(data.error || 'Giriş yapılamadı.');
    }
    if (data.token) setAuthToken(data.token);
    return data.user;
  }

  const user = readStaticUsers().find((u) => u.email === email);
  if (!user) throw new Error('E-posta veya parola hatalı.');
  const hashed = await hashClientPassword(payload.password, user.id);
  if (hashed !== user.passwordHash) throw new Error('E-posta veya parola hatalı.');
  localStorage.setItem(LS_SESSION_UID_KEY, user.id);
  return staticRecordToProfile(user);
}

export async function logoutUser(): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    await sb.auth.signOut();
  } else {
    await tryApiFetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: buildHeaders(false),
    });
  }
  setAuthToken(null);
  try {
    localStorage.removeItem(LS_SESSION_UID_KEY);
    sessionStorage.clear();
  } catch {
    // Ignore storage access errors
  }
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
  const sb = getSupabaseClient();
  if (sb) {
    const { data: authData } = await sb.auth.getUser();
    if (!authData.user) {
      throw new Error('Skor kaydetmek için giriş yapmalısınız.');
    }
    const userId = authData.user.id;
    const existing = await fetchSupabaseProfile(sb, userId);
    if (!existing) throw new Error('Kullanıcı profili bulunamadı.');

    await sb
      .from('profiles')
      .update({
        best_score: Math.max(existing.bestScore, payload.score),
        levels_completed: Math.max(existing.levelsCompleted, payload.levelsCompleted),
        tasks_solved: Math.max(existing.tasksSolved, payload.tasksSolved),
        drones_defeated: existing.dronesDefeated + payload.dronesDefeated,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId);

    const { data: inserted, error } = await sb
      .from('game_scores')
      .insert({
        user_id: userId,
        username: existing.username,
        score: payload.score,
        levels_completed: payload.levelsCompleted,
        tasks_solved: payload.tasksSolved,
        drones_defeated: payload.dronesDefeated,
        accuracy: payload.accuracy,
        play_time_sec: payload.playTimeSec,
      })
      .select('*')
      .single();

    if (error || !inserted) {
      throw new Error('Skor Supabase veritabanına kaydedilemedi.');
    }

    const badgeIds = Array.from(new Set(payload.unlockedBadges));
    if (badgeIds.length > 0) {
      await sb.from('user_badges').upsert(
        badgeIds.map((badgeId) => ({ user_id: userId, badge_id: badgeId })),
        { onConflict: 'user_id,badge_id' },
      );
    }

    const updated = (await fetchSupabaseProfile(sb, userId)) || existing;
    return {
      user: updated,
      entry: {
        id: String(inserted.id),
        userId,
        username: existing.username,
        score: Number(inserted.score),
        levelsCompleted: Number(inserted.levels_completed),
        tasksSolved: Number(inserted.tasks_solved),
        dronesDefeated: Number(inserted.drones_defeated),
        accuracy: Number(inserted.accuracy),
        playTimeSec: Number(inserted.play_time_sec),
        createdAt: String(inserted.created_at),
      },
    };
  }

  const res = await tryApiFetch('/api/scores', {
    method: 'POST',
    credentials: 'include',
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  if (res) {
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

  const uid = localStorage.getItem(LS_SESSION_UID_KEY);
  const users = readStaticUsers();
  const user = users.find((u) => u.id === uid);
  if (!user) throw new Error('Skor kaydetmek için giriş yapmalısınız.');

  user.bestScore = Math.max(user.bestScore, payload.score);
  user.levelsCompleted = Math.max(user.levelsCompleted, payload.levelsCompleted);
  user.tasksSolved = Math.max(user.tasksSolved, payload.tasksSolved);
  user.dronesDefeated += payload.dronesDefeated;
  user.unlockedBadges = Array.from(new Set([...user.unlockedBadges, ...payload.unlockedBadges]));
  writeStaticUsers(users);

  const entry: LeaderboardEntry = {
    id: crypto.randomUUID(),
    userId: user.id,
    username: user.username,
    score: payload.score,
    levelsCompleted: payload.levelsCompleted,
    tasksSolved: payload.tasksSolved,
    dronesDefeated: payload.dronesDefeated,
    accuracy: payload.accuracy,
    playTimeSec: payload.playTimeSec,
    createdAt: new Date().toISOString(),
  };
  const scores = [...readStaticScores(), entry]
    .sort((a, b) => b.score - a.score)
    .slice(0, 100);
  writeStaticScores(scores);
  return { user: staticRecordToProfile(user), entry };
}

export async function fetchLeaderboard(
  filter: 'all' | 'masters' = 'all',
): Promise<LeaderboardEntry[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data: authData } = await sb.auth.getUser();
    if (!authData.user) {
      throw new Error('Liderlik tablosunu görmek için giriş yapmalısınız.');
    }

    let query = sb
      .from('game_scores')
      .select(
        'id, user_id, username, score, levels_completed, tasks_solved, drones_defeated, accuracy, play_time_sec, created_at',
      )
      .order('score', { ascending: false })
      .limit(50);

    if (filter === 'masters') {
      query = query.gte('levels_completed', 4);
    }

    const { data, error } = await query;
    if (error || !data) return [];
    return data.map((row) => ({
      id: String(row.id),
      userId: String(row.user_id),
      username: String(row.username),
      score: Number(row.score || 0),
      levelsCompleted: Number(row.levels_completed || 0),
      tasksSolved: Number(row.tasks_solved || 0),
      dronesDefeated: Number(row.drones_defeated || 0),
      accuracy: Number(row.accuracy || 0),
      playTimeSec: Number(row.play_time_sec || 0),
      createdAt: String(row.created_at),
    }));
  }

  const res = await tryApiFetch(`/api/leaderboard?filter=${filter}`, {
    credentials: 'include',
    headers: buildHeaders(false),
  });
  if (res) {
    if (!res.ok) throw new Error('Liderlik tablosunu görmek için giriş yapmalısınız.');
    const data = (await res.json()) as { entries: LeaderboardEntry[] };
    return data.entries || [];
  }

  const uid = localStorage.getItem(LS_SESSION_UID_KEY);
  if (!uid) {
    throw new Error('Liderlik tablosunu görmek için giriş yapmalısınız.');
  }

  const scores = readStaticScores();
  return (filter === 'masters' ? scores.filter((s) => s.levelsCompleted >= 4) : scores).slice(
    0,
    50,
  );
}
