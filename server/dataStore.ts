import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { LeaderboardEntry, UserProfile } from '../src/types/game.ts';

interface StoredLocalUser {
  id: string;
  email: string;
  username: string;
  passwordSalt: string;
  passwordHash: string;
  bestScore: number;
  levelsCompleted: number;
  tasksSolved: number;
  dronesDefeated: number;
  unlockedBadges: string[];
  createdAt: string;
}

interface LocalDatabaseFile {
  users: StoredLocalUser[];
  scores: LeaderboardEntry[];
}

export interface ScoreSubmission {
  score: number;
  levelsCompleted: number;
  tasksSolved: number;
  dronesDefeated: number;
  accuracy: number;
  playTimeSec: number;
  unlockedBadges: string[];
}

const DATA_DIR = path.resolve('.data');
const DATA_FILE = path.join(DATA_DIR, 'py09-store.json');

function getSupabaseConfig(): {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
} | null {
  const url = (process.env['SUPABASE_URL'] || '').trim();
  const anonKey = (process.env['SUPABASE_ANON_KEY'] || '').trim();
  const serviceRoleKey = (process.env['SUPABASE_SERVICE_ROLE_KEY'] || '').trim();
  if (!url || !anonKey) return null;
  return { url, anonKey, serviceRoleKey };
}

function getSupabasePublicClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  return createClient(cfg.url, cfg.anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function getSupabaseWriteClient(userJwt?: string): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  if (cfg.serviceRoleKey) {
    return createClient(cfg.url, cfg.serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return createClient(cfg.url, cfg.anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: userJwt ? { headers: { Authorization: `Bearer ${userJwt}` } } : undefined,
  });
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function readLocalDb(): LocalDatabaseFile {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      return { users: [], scores: [] };
    }
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalDatabaseFile>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      scores: Array.isArray(parsed.scores) ? parsed.scores : [],
    };
  } catch {
    return { users: [], scores: [] };
  }
}

function writeLocalDb(db: LocalDatabaseFile): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2), 'utf8');
}

function toUserProfile(u: StoredLocalUser): UserProfile {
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

export async function registerWithEmail(params: {
  email: string;
  password: string;
  username: string;
}): Promise<{ user: UserProfile; supabaseAccessToken?: string }> {
  const email = params.email.trim().toLowerCase();
  const username = params.username.trim();
  const sb = getSupabasePublicClient();

  if (sb) {
    const { data, error } = await sb.auth.signUp({
      email,
      password: params.password,
      options: { data: { username } },
    });
    if (error || !data.user) {
      throw new Error(error?.message || 'Supabase kayıt işlemi başarısız oldu.');
    }

    const accessToken = data.session?.access_token;
    const writer = getSupabaseWriteClient(accessToken);
    if (writer) {
      await writer.from('profiles').upsert(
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
    }

    return {
      user: {
        id: data.user.id,
        email,
        username,
        bestScore: 0,
        levelsCompleted: 0,
        tasksSolved: 0,
        dronesDefeated: 0,
        unlockedBadges: [],
      },
      supabaseAccessToken: accessToken,
    };
  }

  const db = readLocalDb();
  if (db.users.some((u) => u.email === email)) {
    throw new Error('Bu e-posta adresi ile zaten bir hesap kayıtlı.');
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const newUser: StoredLocalUser = {
    id: crypto.randomUUID(),
    email,
    username,
    passwordSalt: salt,
    passwordHash: hashPassword(params.password, salt),
    bestScore: 0,
    levelsCompleted: 0,
    tasksSolved: 0,
    dronesDefeated: 0,
    unlockedBadges: [],
    createdAt: new Date().toISOString(),
  };

  db.users.push(newUser);
  writeLocalDb(db);
  return { user: toUserProfile(newUser) };
}

export async function loginWithEmail(params: {
  email: string;
  password: string;
}): Promise<{ user: UserProfile; supabaseAccessToken?: string }> {
  const email = params.email.trim().toLowerCase();
  const sb = getSupabasePublicClient();

  if (sb) {
    const { data, error } = await sb.auth.signInWithPassword({
      email,
      password: params.password,
    });
    if (error || !data.user) {
      throw new Error('E-posta veya parola hatalı.');
    }

    const accessToken = data.session?.access_token;
    const profile = await getUserProfileById(data.user.id, accessToken);
    if (profile) {
      return { user: profile, supabaseAccessToken: accessToken };
    }

    const fallbackName =
      (data.user.user_metadata?.['username'] as string | undefined) ||
      email.split('@')[0] ||
      'Ajan';
    const writer = getSupabaseWriteClient(accessToken);
    if (writer) {
      await writer.from('profiles').upsert(
        {
          id: data.user.id,
          email,
          username: fallbackName,
        },
        { onConflict: 'id' },
      );
    }

    return {
      user: {
        id: data.user.id,
        email,
        username: fallbackName,
        bestScore: 0,
        levelsCompleted: 0,
        tasksSolved: 0,
        dronesDefeated: 0,
        unlockedBadges: [],
      },
      supabaseAccessToken: accessToken,
    };
  }

  const db = readLocalDb();
  const found = db.users.find((u) => u.email === email);
  if (
    !found ||
    !found.passwordHash ||
    !verifyPassword(params.password, found.passwordSalt, found.passwordHash)
  ) {
    throw new Error('E-posta veya parola hatalı.');
  }
  return { user: toUserProfile(found) };
}

export async function getUserProfileById(
  userId: string,
  supabaseAccessToken?: string,
): Promise<UserProfile | null> {
  const client = getSupabaseWriteClient(supabaseAccessToken) || getSupabasePublicClient();
  if (client) {
    const { data: profile } = await client
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();
    if (!profile) return null;

    const { data: badges } = await client
      .from('user_badges')
      .select('badge_id')
      .eq('user_id', userId);

    return {
      id: profile.id as string,
      email: profile.email as string,
      username: profile.username as string,
      bestScore: Number(profile.best_score || 0),
      levelsCompleted: Number(profile.levels_completed || 0),
      tasksSolved: Number(profile.tasks_solved || 0),
      dronesDefeated: Number(profile.drones_defeated || 0),
      unlockedBadges: (badges || []).map((b) => String(b.badge_id)),
    };
  }

  const db = readLocalDb();
  const user = db.users.find((u) => u.id === userId);
  return user ? toUserProfile(user) : null;
}

export async function recordGameScore(
  userId: string,
  payload: ScoreSubmission,
  supabaseAccessToken?: string,
): Promise<{ user: UserProfile; entry: LeaderboardEntry }> {
  const writer = getSupabaseWriteClient(supabaseAccessToken);

  if (writer) {
    const existing = await getUserProfileById(userId, supabaseAccessToken);
    if (!existing) {
      throw new Error('Kullanıcı profili bulunamadı.');
    }

    const nextBest = Math.max(existing.bestScore, payload.score);
    const nextLevels = Math.max(existing.levelsCompleted, payload.levelsCompleted);
    const nextTasks = Math.max(existing.tasksSolved, payload.tasksSolved);
    const nextDrones = existing.dronesDefeated + payload.dronesDefeated;

    await writer
      .from('profiles')
      .update({
        best_score: nextBest,
        levels_completed: nextLevels,
        tasks_solved: nextTasks,
        drones_defeated: nextDrones,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId);

    const { data: inserted, error: insertError } = await writer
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

    if (insertError) {
      throw new Error('Skor Supabase veritabanına kaydedilemedi.');
    }

    const badgeIds = Array.from(new Set(payload.unlockedBadges));
    if (badgeIds.length > 0) {
      await writer.from('user_badges').upsert(
        badgeIds.map((badgeId) => ({ user_id: userId, badge_id: badgeId })),
        { onConflict: 'user_id,badge_id' },
      );
    }

    const updated = (await getUserProfileById(userId, supabaseAccessToken)) || existing;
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

  const db = readLocalDb();
  const user = db.users.find((u) => u.id === userId);
  if (!user) {
    throw new Error('Kullanıcı hesabı bulunamadı.');
  }

  user.bestScore = Math.max(user.bestScore, payload.score);
  user.levelsCompleted = Math.max(user.levelsCompleted, payload.levelsCompleted);
  user.tasksSolved = Math.max(user.tasksSolved, payload.tasksSolved);
  user.dronesDefeated += payload.dronesDefeated;

  for (const badgeId of payload.unlockedBadges) {
    if (!user.unlockedBadges.includes(badgeId)) {
      user.unlockedBadges.push(badgeId);
    }
  }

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

  db.scores.push(entry);
  db.scores.sort((a, b) => b.score - a.score);
  if (db.scores.length > 200) {
    db.scores = db.scores.slice(0, 200);
  }
  writeLocalDb(db);

  return { user: toUserProfile(user), entry };
}

export async function getLeaderboard(filter: 'all' | 'masters' = 'all'): Promise<LeaderboardEntry[]> {
  const client = getSupabasePublicClient();
  if (client) {
    let query = client
      .from('game_scores')
      .select('id, user_id, username, score, levels_completed, tasks_solved, drones_defeated, accuracy, play_time_sec, created_at')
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

  const db = readLocalDb();
  const filtered = filter === 'masters'
    ? db.scores.filter((s) => s.levelsCompleted >= 4)
    : db.scores;

  return [...filtered]
    .sort((a, b) => b.score - a.score)
    .slice(0, 50);
}
