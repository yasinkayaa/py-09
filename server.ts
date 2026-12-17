import 'dotenv/config';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import { createServer as createViteServer } from 'vite';
import {
  SESSION_COOKIE_NAME,
  createServerSession,
  deleteServerSession,
  getServerSession,
  isAllowedRequestOrigin,
  type ServerSessionEntry,
} from './server/oauthHelpers.ts';
import {
  getLeaderboard,
  getUserProfileById,
  loginWithEmail,
  recordGameScore,
  registerWithEmail,
} from './server/dataStore.ts';

const VALID_BADGE_IDS = new Set([
  'first_input',
  'branch_master',
  'loop_forge',
  'while_breaker',
  'sharpshooter',
  'zero_hint',
  'aegis_savior',
]);

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

function extractSessionFromRequest(req: Request): {
  sessionId: string | undefined;
  session: ServerSessionEntry | null;
  viaCookie: boolean;
} {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const session = getServerSession(token);
    if (session) return { sessionId: token, session, viaCookie: false };
  }
  const cookieSid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getServerSession(cookieSid);
  if (session) return { sessionId: cookieSid, session, viaCookie: true };
  return { sessionId: undefined, session: null, viaCookie: false };
}

function validateOriginForCookieMutation(req: Request, res: Response, viaCookie: boolean): boolean {
  if (!viaCookie) return true;
  if (!isAllowedRequestOrigin(req.headers.origin, req.headers['x-forwarded-host'], req.headers.host)) {
    res.status(403).json({ error: 'Geçersiz istek kaynağı.' });
    return false;
  }
  return true;
}

// 1. E-posta ile kayıt
app.post('/api/auth/register', async (req: Request, res: Response) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Geçerli bir e-posta adresi girin.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Parola en az 6 karakter olmalıdır.' });
      return;
    }
    if (username.length < 2 || username.length > 24) {
      res.status(400).json({ error: 'Oyuncu adı 2 ile 24 karakter arasında olmalıdır.' });
      return;
    }

    const { user, supabaseAccessToken } = await registerWithEmail({ email, password, username });
    const sessionId = createServerSession(user.id, { supabaseAccessToken });

    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.status(201).json({ user, token: sessionId });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Kayıt işlemi başarısız oldu.';
    res.status(400).json({ error: message });
  }
});

// 2. E-posta ile giriş
app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'E-posta ve parola gereklidir.' });
      return;
    }

    const { user, supabaseAccessToken } = await loginWithEmail({ email, password });
    const sessionId = createServerSession(user.id, { supabaseAccessToken });

    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.json({ user, token: sessionId });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Giriş yapılamadı.';
    res.status(401).json({ error: message });
  }
});

// 3. Oturum bilgisi
app.get('/api/auth/me', async (req: Request, res: Response) => {
  const { session } = extractSessionFromRequest(req);
  if (!session) {
    res.json({ user: null });
    return;
  }
  try {
    const user = await getUserProfileById(session.userId, session.supabaseAccessToken);
    res.json({ user });
  } catch {
    res.json({ user: null });
  }
});

// 4. Çıkış yap (CSRF korumalı)
app.post('/api/auth/logout', (req: Request, res: Response) => {
  const { sessionId, viaCookie } = extractSessionFromRequest(req);
  if (!validateOriginForCookieMutation(req, res, viaCookie)) return;

  deleteServerSession(sessionId);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

// 5. Skor ve rozet kaydetme
app.post('/api/scores', async (req: Request, res: Response) => {
  const { session, viaCookie } = extractSessionFromRequest(req);
  if (!session) {
    res.status(401).json({ error: 'Skor kaydetmek için giriş yapmalısınız.' });
    return;
  }
  if (!validateOriginForCookieMutation(req, res, viaCookie)) return;

  try {
    const score = Math.max(0, Math.min(999999, Math.round(Number(req.body?.score) || 0)));
    const levelsCompleted = Math.max(0, Math.min(4, Math.round(Number(req.body?.levelsCompleted) || 0)));
    const tasksSolved = Math.max(0, Math.min(8, Math.round(Number(req.body?.tasksSolved) || 0)));
    const dronesDefeated = Math.max(0, Math.min(500, Math.round(Number(req.body?.dronesDefeated) || 0)));
    const accuracy = Math.max(0, Math.min(100, Math.round(Number(req.body?.accuracy) || 0)));
    const playTimeSec = Math.max(0, Math.min(86400, Math.round(Number(req.body?.playTimeSec) || 0)));
    const rawBadges = Array.isArray(req.body?.unlockedBadges) ? req.body.unlockedBadges : [];
    const unlockedBadges = rawBadges.filter(
      (b: unknown): b is string => typeof b === 'string' && VALID_BADGE_IDS.has(b),
    );

    const result = await recordGameScore(
      session.userId,
      {
        score,
        levelsCompleted,
        tasksSolved,
        dronesDefeated,
        accuracy,
        playTimeSec,
        unlockedBadges,
      },
      session.supabaseAccessToken,
    );

    res.status(201).json(result);
  } catch (err) {
    console.error('Score save error:', err);
    res.status(500).json({ error: 'Skor kaydedilirken bir hata oluştu.' });
  }
});

// 6. Liderlik Tablosu (Yalnızca giriş yapmış kullanıcılar için)
app.get('/api/leaderboard', async (req: Request, res: Response) => {
  const { session } = extractSessionFromRequest(req);
  if (!session) {
    res.status(401).json({ error: 'Liderlik tablosunu görmek için giriş yapmalısınız.' });
    return;
  }
  try {
    const filter = req.query['filter'] === 'masters' ? 'masters' : 'all';
    const entries = await getLeaderboard(filter);
    res.json({ entries });
  } catch (err) {
    console.error('Leaderboard error:', err);
    res.status(500).json({ error: 'Liderlik tablosu yüklenemedi.' });
  }
});

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`PY-09 server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
