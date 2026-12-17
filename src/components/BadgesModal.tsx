import React from 'react';
import {
  Award,
  CheckCircle2,
  Crosshair,
  GitBranch,
  Infinity as InfinityIcon,
  Lock,
  Repeat,
  Shield,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { BADGE_DEFINITIONS } from '../game/badges';
import type { BadgeDefinition } from '../types/game';

interface BadgesModalProps {
  unlockedBadgeIds: string[];
  onClose: () => void;
}

function renderBadgeIcon(icon: BadgeDefinition['icon'], unlocked: boolean, accent: string) {
  const color = unlocked ? accent : '#475569';
  const props = { className: 'h-5 w-5', style: { color } };
  switch (icon) {
    case 'terminal':
      return <Terminal {...props} />;
    case 'git-branch':
      return <GitBranch {...props} />;
    case 'repeat':
      return <Repeat {...props} />;
    case 'infinity':
      return <InfinityIcon {...props} />;
    case 'crosshair':
      return <Crosshair {...props} />;
    case 'sparkles':
      return <Sparkles {...props} />;
    case 'shield':
      return <Shield {...props} />;
  }
}

export const BadgesModal: React.FC<BadgesModalProps> = ({ unlockedBadgeIds, onClose }) => {
  const unlockedSet = new Set(unlockedBadgeIds);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#06090f]/90 p-4">
      <div className="flex max-h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#101520] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-3">
            <Award className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-xl font-semibold text-slate-100">Başarı Rozetleri</h2>
              <p className="text-xs text-slate-400">
                <span className="font-mono text-amber-400 tabular-nums">
                  {unlockedSet.size}/{BADGE_DEFINITIONS.length}
                </span>{' '}
                rozet kazanıldı
              </p>
            </div>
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

        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-6 sm:grid-cols-2">
          {BADGE_DEFINITIONS.map((badge) => {
            const unlocked = unlockedSet.has(badge.id);
            return (
              <div
                key={badge.id}
                className={`flex items-start gap-4 rounded-lg border p-4 transition-colors ${
                  unlocked
                    ? 'border-slate-700 bg-[#141b2a]'
                    : 'border-slate-800/80 bg-[#0b0f18] opacity-75'
                }`}
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-[#090c12]">
                  {renderBadgeIcon(badge.icon, unlocked, badge.accent)}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="truncate text-base font-semibold text-slate-100">
                      {badge.title}
                    </h3>
                    {unlocked ? (
                      <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Kazanıldı
                      </span>
                    ) : (
                      <span className="flex shrink-0 items-center gap-1 text-xs text-slate-500">
                        <Lock className="h-3 w-3" />
                        Kilitli
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-400">{badge.topic}</div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-300">
                    {badge.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
