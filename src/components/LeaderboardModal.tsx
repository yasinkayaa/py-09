import React, { useEffect, useState } from 'react';
import { Trophy, X } from 'lucide-react';
import type { LeaderboardEntry } from '../types/game';
import { fetchLeaderboard } from '../lib/api';

interface LeaderboardModalProps {
  currentUserId?: string;
  onClose: () => void;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  currentUserId,
  onClose,
}) => {
  const [filter, setFilter] = useState<'all' | 'masters'>('all');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!currentUserId) {
      setEntries([]);
      setLoading(false);
      setError('Liderlik tablosunu görmek için giriş yapmalısınız.');
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    fetchLeaderboard(filter)
      .then((list) => {
        if (active) setEntries(list);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Skorlar yüklenemedi.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filter, currentUserId]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#06090f]/90 p-4">
      <div className="flex max-h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#101520] shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-5 w-5 text-amber-400" />
            <h2 className="text-xl font-semibold text-slate-100">Liderlik Tablosu</h2>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 rounded-lg bg-[#0a0e17] p-1">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  filter === 'all'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Tüm Skorlar
              </button>
              <button
                type="button"
                onClick={() => setFilter('masters')}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  filter === 'masters'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                4 Bölümü Bitirenler
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Kapat"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="py-16 text-center text-sm text-slate-400">Liderlik tablosu yükleniyor...</div>
          ) : error ? (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-4 text-sm text-rose-200">
              {error}
            </div>
          ) : entries.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-base font-medium text-slate-200">Henüz kayıtlı skor bulunmuyor</p>
              <p className="mt-1.5 text-sm text-slate-400">
                İlk operasyonu tamamlayıp skorunu kaydederek liderlik koltuğuna otur.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                    <th className="py-3 pr-4">Sıra</th>
                    <th className="py-3 pr-4">Oyuncu</th>
                    <th className="py-3 pr-4 text-right">Skor</th>
                    <th className="py-3 pr-4 text-right">Bölüm</th>
                    <th className="py-3 pr-4 text-right">Görev</th>
                    <th className="py-3 pr-4 text-right">İsabet</th>
                    <th className="py-3 text-right">Tarih</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {entries.map((entry, idx) => {
                    const isMe = currentUserId && entry.userId === currentUserId;
                    return (
                      <tr
                        key={entry.id}
                        className={isMe ? 'bg-amber-500/10' : 'hover:bg-slate-800/35'}
                      >
                        <td className="py-3 pr-4 font-mono text-xs font-semibold text-slate-300 tabular-nums">
                          #{idx + 1}
                        </td>
                        <td className="py-3 pr-4">
                          <span className="font-medium text-slate-100">{entry.username}</span>
                        </td>
                        <td className="py-3 pr-4 text-right font-mono font-semibold text-amber-400 tabular-nums">
                          {entry.score.toLocaleString('tr-TR')}
                        </td>
                        <td className="py-3 pr-4 text-right font-mono text-slate-300 tabular-nums">
                          {entry.levelsCompleted}/4
                        </td>
                        <td className="py-3 pr-4 text-right font-mono text-cyan-300 tabular-nums">
                          {entry.tasksSolved}/8
                        </td>
                        <td className="py-3 pr-4 text-right font-mono text-slate-300 tabular-nums">
                          %{entry.accuracy}
                        </td>
                        <td className="py-3 text-right font-mono text-xs text-slate-400 tabular-nums">
                          {new Date(entry.createdAt).toLocaleDateString('tr-TR')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
