import React, { useState } from 'react';
import { LogOut, Mail, User as UserIcon, X } from 'lucide-react';
import type { UserProfile } from '../types/game';
import { BADGE_DEFINITIONS } from '../game/badges';
import { loginUser, logoutUser, registerUser } from '../lib/api';

interface AuthModalProps {
  user: UserProfile | null;
  onAuthChange: (user: UserProfile | null) => void;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ user, onAuthChange, onClose }) => {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const profile =
        mode === 'register'
          ? await registerUser({ email, password, username })
          : await loginUser({ email, password });
      onAuthChange(profile);
      setSuccessMsg(
        mode === 'register' ? 'Hesabınız oluşturuldu ve giriş yapıldı.' : 'Tekrar hoş geldiniz.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'İşlem sırasında bir hata oluştu.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await logoutUser();
    onAuthChange(null);
    setSuccessMsg('Oturum kapatıldı.');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#06080d]/90 p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-800 bg-[#101520] p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <h2 className="text-xl font-semibold tracking-tight text-slate-100">
            {user ? 'Oyuncu Hesabı' : 'Oyuncu Kaydı ve Giriş'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {user ? (
          <div className="mt-5 space-y-5">
            <div className="space-y-2 rounded-lg border border-slate-800 bg-[#0b0f18] p-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-700 bg-slate-800 text-amber-400">
                  <UserIcon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-base font-semibold text-slate-100">
                    {user.username}
                  </div>
                  <div className="truncate text-xs text-slate-400">{user.email}</div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 border-t border-slate-800 pt-3 text-center">
                <div>
                  <div className="font-mono text-lg font-semibold text-amber-400 tabular-nums">
                    {user.bestScore}
                  </div>
                  <div className="text-xs text-slate-400">En İyi Skor</div>
                </div>
                <div>
                  <div className="font-mono text-lg font-semibold text-cyan-400 tabular-nums">
                    {user.levelsCompleted}/4
                  </div>
                  <div className="text-xs text-slate-400">Bölüm</div>
                </div>
                <div>
                  <div className="font-mono text-lg font-semibold text-emerald-400 tabular-nums">
                    {user.unlockedBadges.length}/{BADGE_DEFINITIONS.length}
                  </div>
                  <div className="text-xs text-slate-400">Rozet</div>
                </div>
              </div>
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-200"
              >
                {error}
              </p>
            )}
            {successMsg && (
              <p className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-200">
                {successMsg}
              </p>
            )}

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
              >
                <LogOut className="h-4 w-4" />
                Çıkış Yap
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-amber-500 px-5 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400"
              >
                Devam Et
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0b0f18] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`rounded-md py-2 text-xs font-semibold transition-colors ${
                  mode === 'register'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                E-posta ile Kayıt Ol
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`rounded-md py-2 text-xs font-semibold transition-colors ${
                  mode === 'login'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Giriş Yap
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === 'register' && (
                <div>
                  <label
                    htmlFor="auth-username"
                    className="mb-1 block text-xs font-medium text-slate-300"
                  >
                    Oyuncu Adı
                  </label>
                  <input
                    id="auth-username"
                    type="text"
                    required
                    minLength={2}
                    maxLength={24}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Örn. Kivilcim"
                    className="w-full rounded-lg border border-slate-700 bg-[#0b0f18] px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  E-posta Adresi
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ornek@eposta.com"
                  className="w-full rounded-lg border border-slate-700 bg-[#0b0f18] px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Parola
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="En az 6 karakter"
                  className="w-full rounded-lg border border-slate-700 bg-[#0b0f18] px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                />
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-200"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-60"
              >
                <Mail className="h-4 w-4" />
                {submitting
                  ? 'İşleniyor...'
                  : mode === 'register'
                    ? 'E-posta ile Kayıt Ol'
                    : 'E-posta ile Giriş Yap'}
              </button>
            </form>

            <p className="text-center text-xs text-slate-400">
              Skorların ve başarı rozetlerin Supabase hesabına kaydedilir.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
