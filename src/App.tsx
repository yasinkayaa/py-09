import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  MousePointerClick,
  Play,
  RotateCcw,
  Shield,
  Terminal,
  Trophy,
  User as UserIcon,
  Volume2,
  VolumeX,
} from 'lucide-react';
import briefingImageUrl from './assets/images/aegis_station_briefing_1797535434323.jpg';
import { FpsEngine } from './game/fpsEngine';
import { STORY_LEVELS } from './game/levels';
import { BADGE_DEFINITIONS } from './game/badges';
import { soundEngine } from './game/soundEngine';
import { fetchCurrentUser, submitGameScore } from './lib/api';
import type { GameHudState, UserProfile } from './types/game';
import { AuthModal } from './components/AuthModal';
import { PythonTerminalModal } from './components/PythonTerminalModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { BadgesModal } from './components/BadgesModal';

type ScreenMode = 'menu' | 'briefing' | 'playing' | 'level_complete' | 'victory' | 'defeated';

const INITIAL_HUD: GameHudState = {
  levelIndex: 0,
  health: 100,
  maxHealth: 100,
  ammo: 30,
  maxAmmo: 30,
  score: 0,
  dronesRemaining: 3,
  dronesTotal: 3,
  solvedTaskIds: [],
  doorUnlocked: false,
  nearbyTerminalIndex: null,
  nearbyExitDoor: false,
  pointerLocked: false,
  hitMarker: false,
  damageFlash: false,
  shotsFired: 0,
  shotsHit: 0,
  hintsUsedInLevel: 0,
  elapsedSec: 0,
  statusMessage: null,
};

const BRIEFING_IMAGE_URL = briefingImageUrl;

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FpsEngine | null>(null);

  const [screen, setScreen] = useState<ScreenMode>('menu');
  const [levelIndex, setLevelIndex] = useState(0);
  const [hud, setHud] = useState<GameHudState>(INITIAL_HUD);
  const [activeTerminalIndex, setActiveTerminalIndex] = useState<number | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  // Campaign cumulative progress
  const [totalDronesDefeated, setTotalDronesDefeated] = useState(0);
  const [allSolvedTaskIds, setAllSolvedTaskIds] = useState<string[]>([]);
  const [sessionBadges, setSessionBadges] = useState<string[]>([]);
  const [newBadgeToast, setNewBadgeToast] = useState<string | null>(null);

  // User & Modals
  const [user, setUser] = useState<UserProfile | null>(null);
  const [showAuth, setShowAuth] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showBadges, setShowBadges] = useState(false);
  const [savingScore, setSavingScore] = useState(false);
  const [scoreSavedMsg, setScoreSavedMsg] = useState<string | null>(null);

  // Stable refs for FPS engine callbacks
  const totalDronesRef = useRef(0);
  const allSolvedRef = useRef<string[]>([]);
  const sessionBadgesRef = useRef<string[]>([]);
  const userRef = useRef<UserProfile | null>(null);

  useEffect(() => {
    totalDronesRef.current = totalDronesDefeated;
  }, [totalDronesDefeated]);

  useEffect(() => {
    allSolvedRef.current = allSolvedTaskIds;
  }, [allSolvedTaskIds]);

  useEffect(() => {
    sessionBadgesRef.current = sessionBadges;
  }, [sessionBadges]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // Load current session user on boot
  useEffect(() => {
    fetchCurrentUser()
      .then((profile) => {
        if (profile) {
          setUser(profile);
          setSessionBadges((prev) => Array.from(new Set([...prev, ...profile.unlockedBadges])));
        }
      })
      .catch(() => {
        // Ignore unauthenticated boot
      });
  }, []);

  const unlockBadges = useCallback((ids: string[]) => {
    setSessionBadges((prev) => {
      const next = new Set(prev);
      let newlyAdded: string | null = null;
      for (const id of ids) {
        if (!next.has(id)) {
          next.add(id);
          newlyAdded = id;
        }
      }
      if (newlyAdded) {
        const def = BADGE_DEFINITIONS.find((b) => b.id === newlyAdded);
        if (def) {
          setNewBadgeToast(`Yeni Rozet: ${def.title}`);
          window.setTimeout(() => setNewBadgeToast(null), 4000);
        }
      }
      return Array.from(next);
    });
  }, []);

  const persistProgress = useCallback(
    async (
      score: number,
      levelsDone: number,
      tasksCount: number,
      dronesCount: number,
      shotsFired: number,
      shotsHit: number,
      elapsedSec: number,
      badgesList: string[],
    ) => {
      if (!userRef.current) return;
      setSavingScore(true);
      setScoreSavedMsg(null);
      try {
        const accuracy = shotsFired > 0 ? Math.round((shotsHit / shotsFired) * 100) : 100;
        const { user: updated } = await submitGameScore({
          score,
          levelsCompleted: levelsDone,
          tasksSolved: tasksCount,
          dronesDefeated: dronesCount,
          accuracy,
          playTimeSec: elapsedSec,
          unlockedBadges: badgesList,
        });
        setUser(updated);
        setScoreSavedMsg('Skor ve başarı rozetleri otomatik olarak kaydedildi.');
      } catch (err) {
        setScoreSavedMsg(err instanceof Error ? err.message : 'Skor kaydedilemedi.');
      } finally {
        setSavingScore(false);
      }
    },
    [],
  );

  // Initialize Three.js FPS Engine ONCE inside stable isolated mount ref
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new FpsEngine(mount, {
      onHudUpdate: (nextHud) => setHud(nextHud),
      onOpenTerminal: (taskIdx) => setActiveTerminalIndex(taskIdx),
      onLevelComplete: (stats) => {
        const nextTotalDrones = totalDronesRef.current + stats.dronesDefeatedInLevel;
        setTotalDronesDefeated(nextTotalDrones);

        const nextCompleted = Math.max(stats.levelIndex + 1, 1);

        const earned: string[] = [];
        if (stats.levelIndex === 0) earned.push('first_input');
        if (stats.levelIndex === 1) earned.push('branch_master');
        if (stats.levelIndex === 2) earned.push('loop_forge');
        if (stats.levelIndex === 3) earned.push('while_breaker');

        const snap = engine.getStatsSnapshot();
        if (snap.hintsUsedInLevel === 0) earned.push('zero_hint');

        const accuracy =
          stats.shotsFired > 0 ? Math.round((stats.shotsHit / stats.shotsFired) * 100) : 0;
        if (nextTotalDrones >= 10 && accuracy >= 75) earned.push('sharpshooter');

        const isFinal = stats.levelIndex >= STORY_LEVELS.length - 1;
        if (isFinal && allSolvedRef.current.length >= 8) {
          earned.push('aegis_savior');
        }

        const mergedBadges = Array.from(new Set([...sessionBadgesRef.current, ...earned]));
        if (earned.length > 0) unlockBadges(earned);

        setScoreSavedMsg(null);
        setScreen(isFinal ? 'victory' : 'level_complete');

        if (userRef.current) {
          void persistProgress(
            stats.score,
            isFinal ? 4 : nextCompleted,
            allSolvedRef.current.length,
            nextTotalDrones,
            stats.shotsFired,
            stats.shotsHit,
            snap.elapsedSec,
            mergedBadges,
          );
        }
      },
      onPlayerDefeated: () => {
        setScreen('defeated');
      },
    });

    engineRef.current = engine;
    engine.loadLevel(STORY_LEVELS[0], 0, 0, true);
    engine.setActive(false);

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [persistProgress, unlockBadges]);

  const currentLevel = STORY_LEVELS[levelIndex] || STORY_LEVELS[0];

  const allUnlockedBadges = useMemo(() => {
    return Array.from(new Set([...sessionBadges, ...(user?.unlockedBadges || [])]));
  }, [sessionBadges, user]);

  const startCampaignAtLevel = (idx: number, freshCampaign: boolean) => {
    const targetLevel = STORY_LEVELS[idx];
    if (!targetLevel) return;
    setLevelIndex(idx);
    setActiveTerminalIndex(null);
    setScoreSavedMsg(null);
    if (freshCampaign) {
      setTotalDronesDefeated(0);
      setAllSolvedTaskIds([]);
    }
    engineRef.current?.loadLevel(
      targetLevel,
      idx,
      freshCampaign ? 0 : hud.score,
      freshCampaign,
    );
    engineRef.current?.setActive(false);
    setScreen('briefing');
  };

  const enterArena = () => {
    setScreen('playing');
    engineRef.current?.setActive(true);
    engineRef.current?.setPaused(false);
  };

  const handleOpenTerminalByIndex = (taskIdx: number) => {
    soundEngine.playTerminalOpen();
    engineRef.current?.setPaused(true);
    setActiveTerminalIndex(taskIdx);
  };

  const handleCloseTerminal = () => {
    setActiveTerminalIndex(null);
    if (screen === 'playing') {
      engineRef.current?.setPaused(false);
    }
  };

  const handleTaskSolved = (taskId: string, points: number, usedHint: boolean) => {
    engineRef.current?.markTaskSolved(taskId, points, usedHint);
    setAllSolvedTaskIds((prev) => (prev.includes(taskId) ? prev : [...prev, taskId]));
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const handleAuthChange = (nextUser: UserProfile | null) => {
    setUser(nextUser);
    if (nextUser) {
      setSessionBadges((prev) => Array.from(new Set([...prev, ...nextUser.unlockedBadges])));
    } else {
      // Kullanıcı çıkış yaptığında liderlik tablosunu kapat ve tarayıcıdaki tüm oyun ilerlemesini temizle
      setShowLeaderboard(false);
      setShowBadges(false);
      setActiveTerminalIndex(null);
      setLevelIndex(0);
      setHud(INITIAL_HUD);
      setTotalDronesDefeated(0);
      setAllSolvedTaskIds([]);
      setSessionBadges([]);
      setScoreSavedMsg(null);
      setNewBadgeToast(null);
      totalDronesRef.current = 0;
      allSolvedRef.current = [];
      sessionBadgesRef.current = [];
      engineRef.current?.loadLevel(STORY_LEVELS[0], 0, 0, true);
      engineRef.current?.setActive(false);
      setScreen('menu');
    }
  };

  const accuracyPct =
    hud.shotsFired > 0 ? Math.round((hud.shotsHit / hud.shotsFired) * 100) : 100;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#090c12] text-slate-100 select-none">
      {/* Dedicated Isolated 3D WebGL Viewport Container */}
      <div ref={canvasMountRef} className="fixed inset-0 z-0 h-full w-full" />

      {/* Main Hub / Menu Screen */}
      {screen === 'menu' && (
        <div className="fixed inset-0 z-20 flex flex-col overflow-y-auto bg-[#090c12]">
          {/* Strict 3-Zone Top Bar Contract */}
          <header className="flex items-center justify-between gap-8 border-b border-slate-800/90 bg-[#0b0f18] px-6 py-4 lg:px-10">
            <a
              href="#top"
              onClick={(e) => e.preventDefault()}
              className="whitespace-nowrap shrink-0 font-display text-lg font-bold tracking-tight text-slate-100"
            >
              PY-09: Çekirdek Operasyonu
            </a>

            <nav className="hidden items-center gap-6 text-sm font-medium text-slate-300 md:flex">
              <a
                href="#sektorler"
                className="whitespace-nowrap shrink-0 transition-colors hover:text-amber-400"
              >
                Bölümler
              </a>
              {user && (
                <button
                  type="button"
                  onClick={() => setShowLeaderboard(true)}
                  className="whitespace-nowrap shrink-0 transition-colors hover:text-amber-400"
                >
                  Liderlik Tablosu
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowBadges(true)}
                className="whitespace-nowrap shrink-0 transition-colors hover:text-amber-400"
              >
                Rozetler
              </button>
              <button
                type="button"
                onClick={() => setShowAuth(true)}
                className="whitespace-nowrap shrink-0 transition-colors hover:text-amber-400"
              >
                {user ? user.username : 'Hesap'}
              </button>
            </nav>

            <div className="shrink-0">
              <button
                type="button"
                onClick={() => startCampaignAtLevel(0, true)}
                className="whitespace-nowrap shrink-0 rounded-lg bg-amber-500 px-5 py-2.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-400"
              >
                Operasyona Başla
              </button>
            </div>
          </header>

          {/* Hero Section */}
          <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-10 px-6 py-8 lg:px-10 lg:py-10">
            <section className="relative overflow-hidden rounded-2xl border border-slate-800 bg-[#101622]">
              {!heroImgFailed ? (
                <img
                  src={BRIEFING_IMAGE_URL}
                  alt="Aegis-9 yörünge istasyonu koridoru"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="h-[340px] w-full object-cover sm:h-[400px]"
                />
              ) : (
                <div className="h-[340px] w-full bg-gradient-to-br from-[#121928] via-[#0c111d] to-[#080b12] sm:h-[400px]" />
              )}

              {/* Measured Scrim for WCAG AA Contrast */}
              <div className="absolute inset-0 bg-gradient-to-t from-[#090c12] via-[#090c12]/70 to-[#090c12]/25" />

              <div className="absolute inset-x-0 bottom-0 p-6 sm:p-10">
                <div className="flex flex-wrap items-center gap-2 text-xs text-amber-400">
                  <span>Hikayeli 3D FPS</span>
                  <span aria-hidden="true">·</span>
                  <span>Gerçek Python Derleyicisi</span>
                  <span aria-hidden="true">·</span>
                  <span>4 Sektör / 8 Kodlama Görevi</span>
                </div>

                <h1 className="mt-2 max-w-2xl text-balance text-3xl font-bold tracking-tight text-white sm:text-5xl">
                  Aegis-9 İstasyonunu Python Koduyla Geri Al
                </h1>

                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
                  Kontrolden çıkan HİDRA savunma dronelarını 3D arenada etkisiz hale getir, kilitli
                  terminallerde <code className="font-mono text-cyan-300">input()</code>,{' '}
                  <code className="font-mono text-cyan-300">if / elif / else</code>,{' '}
                  <code className="font-mono text-cyan-300">for</code> ve{' '}
                  <code className="font-mono text-cyan-300">while</code> bulmacaları çözerek
                  bölümleri aç.
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => startCampaignAtLevel(0, true)}
                    className="flex items-center gap-2 rounded-lg bg-amber-500 px-6 py-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400"
                  >
                    <Play className="h-4 w-4" />
                    <span>Bölüm 1’den Başla</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowAuth(true)}
                    className="flex items-center gap-2 rounded-lg border border-slate-700 bg-[#101622]/90 px-5 py-3 text-sm font-medium text-slate-100 transition-colors hover:bg-slate-800"
                  >
                    <UserIcon className="h-4 w-4 text-cyan-400" />
                    <span>{user ? `Hesap: ${user.username}` : 'Giriş Yap / Kayıt Ol'}</span>
                  </button>

                  {user && (
                    <button
                      type="button"
                      onClick={() => setShowLeaderboard(true)}
                      className="flex items-center gap-2 rounded-lg border border-slate-700 bg-[#101622]/90 px-5 py-3 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-800"
                    >
                      <Trophy className="h-4 w-4 text-amber-400" />
                      <span>Liderlik Tablosu</span>
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* 4-Chapter Story Curriculum Grid */}
            <section id="sektorler" className="space-y-4 pb-8">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-semibold text-slate-100">
                    Hikaye Bölümleri ve Python Müfredatı
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Her bölümde bir hikaye bulmacası ve bir pratik kodlama görevi bulunur.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBadges(true)}
                  className="flex items-center gap-2 text-sm font-medium text-cyan-400 transition-colors hover:text-cyan-300"
                >
                  <Award className="h-4 w-4" />
                  <span>
                    Başarı Rozetleri ({allUnlockedBadges.length}/{BADGE_DEFINITIONS.length})
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {STORY_LEVELS.map((lvl, idx) => (
                  <div
                    key={lvl.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#101520] p-5 transition-colors hover:border-slate-700"
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span className="font-mono text-amber-400">{lvl.code}</span>
                        <span>
                          {lvl.pythonTopic} · {lvl.droneCount} Dron
                        </span>
                      </div>
                      <h3 className="mt-1.5 text-lg font-semibold text-slate-100">
                        0{lvl.id}. {lvl.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-slate-400">
                        {lvl.storyIntro}
                      </p>

                      <div className="mt-4 space-y-1.5 border-t border-slate-800/80 pt-3 text-xs text-slate-300">
                        {lvl.tasks.map((task) => (
                          <div key={task.id} className="flex items-center justify-between gap-2">
                            <span className="truncate">
                              {task.kind === 'puzzle' ? 'Bulmaca' : 'Pratik Görev'}: {task.title}
                            </span>
                            <span className="shrink-0 font-mono text-cyan-400">
                              {task.topicLabel}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-5 flex items-center justify-between border-t border-slate-800/80 pt-4">
                      <span className="text-xs text-slate-500">{lvl.subtitle}</span>
                      <button
                        type="button"
                        onClick={() => startCampaignAtLevel(idx, idx === 0)}
                        className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-100 transition-colors hover:bg-amber-500 hover:text-slate-950"
                      >
                        Bölümü Başlat
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </main>
        </div>
      )}

      {/* Story Briefing Overlay */}
      {screen === 'briefing' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#06090f]/88 p-4">
          <div className="w-full max-w-2xl rounded-xl border border-slate-700 bg-[#101520] p-7 shadow-2xl">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-mono font-semibold text-amber-400">{currentLevel.code}</span>
              <span>
                Konu: {currentLevel.pythonTopic} · {currentLevel.droneCount} Güvenlik Dronu
              </span>
            </div>

            <h2 className="mt-2 text-3xl font-bold text-slate-100">{currentLevel.title}</h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">{currentLevel.storyIntro}</p>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {currentLevel.tasks.map((task) => (
                <div
                  key={task.id}
                  className="rounded-lg border border-slate-800 bg-[#0a0e17] p-3.5"
                >
                  <div className="text-xs font-semibold text-cyan-400">{task.terminalName}</div>
                  <div className="mt-1 text-sm font-medium text-slate-100">{task.title}</div>
                  <div className="mt-1 text-xs text-slate-400">{task.topicLabel}</div>
                </div>
              ))}
            </div>

            <div className="mt-5 rounded-lg border border-slate-800 bg-[#0a0e17] px-4 py-3 text-xs text-slate-300">
              <span className="font-semibold text-slate-100">Kontroller:</span> WASD ile hareket ·
              Ekrana tıklayarak fareyle nişan al (veya sağ tık / ok tuşları) · Sol tık veya Boşluk
              ile ateş et · Terminal yanında E tuşuna bas (veya alt paneldeki terminal butonuna tıkla).
            </div>

            <div className="mt-6 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setScreen('menu')}
                className="rounded-lg border border-slate-700 px-4 py-2.5 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
              >
                Ana Menü
              </button>
              <button
                type="button"
                onClick={enterArena}
                className="flex items-center gap-2 rounded-lg bg-amber-500 px-6 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400"
              >
                <Play className="h-4 w-4" />
                <span>Arenaya Gir</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active 3D FPS HUD Overlay (Zero backdrop-blur over WebGL) */}
      {screen === 'playing' && (
        <div className="pointer-events-none fixed inset-0 z-10">
          {/* Damage edge flash */}
          {hud.damageFlash && (
            <div className="fixed inset-0 border-8 border-rose-500/70 bg-rose-600/15" />
          )}

          {/* Top-Left Sector & Objective Summary */}
          <div className="pointer-events-auto fixed top-4 left-4 rounded-lg border border-slate-800 bg-[#0b0f18]/92 px-4 py-2.5">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className="font-mono font-semibold text-amber-400">{currentLevel.code}</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-200">{currentLevel.title}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-cyan-400">{currentLevel.pythonTopic}</span>
            </div>
            <div className="mt-1 flex items-center gap-3 text-xs text-slate-300">
              <span className="font-mono tabular-nums">
                Terminaller: {hud.solvedTaskIds.length}/2
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Dron: {hud.dronesRemaining}/{hud.dronesTotal}
              </span>
              <span aria-hidden="true">·</span>
              <span className={hud.doorUnlocked ? 'font-semibold text-emerald-400' : 'text-slate-400'}>
                {hud.doorUnlocked ? 'Çıkış Kapısı Açık' : 'Kapı Kilitli'}
              </span>
            </div>
          </div>

          {/* Top-Right Score, Menu Actions & Mouse Activation Guide */}
          <div className="pointer-events-auto fixed top-4 right-4 flex flex-col items-end gap-2">
            <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0b0f18]/92 px-3 py-2">
              <div className="px-2 text-right">
                <div className="text-[11px] text-slate-400">Skor</div>
                <div className="font-mono text-sm font-semibold text-amber-400 tabular-nums">
                  {hud.score.toLocaleString('tr-TR')}
                </div>
              </div>
              <div className="h-7 w-px bg-slate-800" />
              {user && (
                <button
                  type="button"
                  onClick={() => {
                    engineRef.current?.setPaused(true);
                    setShowLeaderboard(true);
                  }}
                  aria-label="Liderlik Tablosu"
                  className="flex h-9 w-9 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-slate-800 hover:text-amber-400"
                >
                  <Trophy className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.setPaused(true);
                  setShowBadges(true);
                }}
                aria-label="Başarı Rozetleri"
                className="flex h-9 w-9 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-slate-800 hover:text-cyan-400"
              >
                <Award className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.setActive(false);
                  setScreen('menu');
                }}
                className="rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800"
              >
                Menü
              </button>
            </div>

            {/* Mouse Activation Guide */}
            <button
              type="button"
              onClick={() => engineRef.current?.requestPointerLock()}
              className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                hud.pointerLocked
                  ? 'border-emerald-500/40 bg-[#0b0f18]/92 text-emerald-300'
                  : 'border-amber-500/50 bg-[#141925]/95 text-amber-200 hover:bg-amber-500 hover:text-slate-950'
              }`}
            >
              <MousePointerClick className="h-3.5 w-3.5 shrink-0" />
              <span>
                {hud.pointerLocked
                  ? 'Fare aktif · Çıkmak için ESC tuşuna bas'
                  : 'Fareyi aktif etmek için ekrana tıkla · Çıkış: ESC'}
              </span>
            </button>
          </div>

          {/* Center Tactical Crosshair */}
          {activeTerminalIndex === null && (
            <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
              <div className="relative flex h-7 w-7 items-center justify-center">
                <div className="h-1 w-1 rounded-full bg-cyan-300" />
                <div className="absolute top-0 h-2 w-0.5 bg-slate-200/80" />
                <div className="absolute bottom-0 h-2 w-0.5 bg-slate-200/80" />
                <div className="absolute left-0 h-0.5 w-2 bg-slate-200/80" />
                <div className="absolute right-0 h-0.5 w-2 bg-slate-200/80" />
                {hud.hitMarker && (
                  <Crosshair className="absolute h-6 w-6 text-amber-400" />
                )}
              </div>
            </div>
          )}

          {/* Contextual Interaction Prompt */}
          {activeTerminalIndex === null && hud.nearbyTerminalIndex !== null && (
            <div className="pointer-events-auto fixed bottom-28 left-1/2 -translate-x-1/2">
              <button
                type="button"
                onClick={() => handleOpenTerminalByIndex(hud.nearbyTerminalIndex!)}
                className="flex items-center gap-2 rounded-lg border border-cyan-400/60 bg-[#0a131f]/95 px-4 py-2 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-500 hover:text-slate-950"
              >
                <Terminal className="h-4 w-4" />
                <span>
                  [E] {currentLevel.tasks[hud.nearbyTerminalIndex]?.terminalName} — Kodla
                </span>
              </button>
            </div>
          )}

          {activeTerminalIndex === null && hud.nearbyExitDoor && (
            <div className="pointer-events-auto fixed bottom-28 left-1/2 -translate-x-1/2">
              <button
                type="button"
                onClick={() => engineRef.current?.interactNearby()}
                className="flex items-center gap-2 rounded-lg border border-emerald-400/60 bg-[#081c15]/95 px-4 py-2 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500 hover:text-slate-950"
              >
                <Shield className="h-4 w-4" />
                <span>[E] Açık Çıkış Kapısından Sonraki Sektöre Geç</span>
              </button>
            </div>
          )}

          {/* Subtle status banner */}
          {hud.statusMessage && (
            <div className="fixed top-20 left-1/2 -translate-x-1/2 rounded-lg border border-slate-700 bg-[#0b0f18]/92 px-4 py-2 text-xs font-medium text-slate-200">
              {hud.statusMessage}
            </div>
          )}

          {/* Unified Collapsible Bottom Control Dock */}
          <div className="pointer-events-auto fixed bottom-4 left-1/2 z-20 flex w-[min(860px,94vw)] -translate-x-1/2 flex-col items-center">
            <button
              type="button"
              onClick={() => setDockCollapsed((c) => !c)}
              className="mb-1 flex items-center gap-1 rounded-t-md border border-b-0 border-slate-700 bg-[#0b0f18]/95 px-3 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:text-white"
            >
              {dockCollapsed ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span>Paneli Göster</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  <span>Paneli Gizle</span>
                </>
              )}
            </button>

            {!dockCollapsed && (
              <div className="flex w-full flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#0b0f18]/95 px-4 py-3">
                {/* Health & Ammo */}
                <div className="flex items-center gap-5">
                  <div className="w-28">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">Kalkan</span>
                      <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                        {hud.health}
                      </span>
                    </div>
                    <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full bg-emerald-500 transition-transform"
                        style={{
                          width: `${Math.max(0, Math.min(100, (hud.health / hud.maxHealth) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div className="text-left">
                    <div className="text-[11px] text-slate-400">Enerji Mermisi</div>
                    <div className="font-mono text-sm font-semibold text-cyan-300 tabular-nums">
                      {hud.ammo} / {hud.maxAmmo}
                    </div>
                  </div>
                </div>

                {/* Quick Terminal Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  {currentLevel.tasks.map((task, idx) => {
                    const solved = hud.solvedTaskIds.includes(task.id);
                    return (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() => handleOpenTerminalByIndex(idx)}
                        className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                          solved
                            ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300'
                            : 'border-cyan-500/40 bg-cyan-950/40 text-cyan-200 hover:bg-cyan-500 hover:text-slate-950'
                        }`}
                      >
                        {solved ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <Terminal className="h-3.5 w-3.5" />
                        )}
                        <span>
                          Terminal {idx + 1}: {task.topicLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Controls & Audio */}
                <div className="flex items-center gap-2">
                  {!hud.pointerLocked && (
                    <button
                      type="button"
                      onClick={() => engineRef.current?.requestPointerLock()}
                      className="whitespace-nowrap rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-400"
                    >
                      Fareyi Kilitle
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    aria-label={muted ? 'Sesi Aç' : 'Sesi Kapat'}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
                  >
                    {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Level Complete / Victory Screen */}
      {(screen === 'level_complete' || screen === 'victory') && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#06090f]/90 p-4">
          <div className="w-full max-w-xl rounded-xl border border-slate-700 bg-[#101520] p-7 shadow-2xl">
            <div className="text-xs font-semibold text-emerald-400">
              {screen === 'victory' ? 'OPERASYON TAMAMLANDI' : `${currentLevel.code} TEMİZLENDİ`}
            </div>
            <h2 className="mt-1.5 text-3xl font-bold text-slate-100">
              {screen === 'victory'
                ? 'Aegis-9 İstasyonu Kurtarıldı!'
                : `${currentLevel.title} Tamamlandı`}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">{currentLevel.storyOutro}</p>

            <div className="mt-5 grid grid-cols-3 gap-3 rounded-lg border border-slate-800 bg-[#0a0e17] p-4 text-center">
              <div>
                <div className="font-mono text-2xl font-bold text-amber-400 tabular-nums">
                  {hud.score.toLocaleString('tr-TR')}
                </div>
                <div className="text-xs text-slate-400">Toplam Skor</div>
              </div>
              <div>
                <div className="font-mono text-2xl font-bold text-cyan-400 tabular-nums">
                  {allSolvedTaskIds.length}/8
                </div>
                <div className="text-xs text-slate-400">Python Görevi</div>
              </div>
              <div>
                <div className="font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                  %{accuracyPct}
                </div>
                <div className="text-xs text-slate-400">İsabet Oranı</div>
              </div>
            </div>

            {savingScore && (
              <p className="mt-4 rounded-lg border border-cyan-500/30 bg-cyan-950/30 px-3.5 py-2.5 text-xs text-cyan-200">
                Bölüm skoru otomatik olarak kaydediliyor...
              </p>
            )}

            {!savingScore && scoreSavedMsg && (
              <p className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-200">
                {scoreSavedMsg}
              </p>
            )}

            {!user && (
              <p className="mt-4 rounded-lg border border-slate-700 bg-[#0a0e17] px-3.5 py-2.5 text-xs text-slate-400">
                Bölüm skorlarının otomatik kaydedilmesi ve liderlik tablosunu görmek için hesabına
                giriş yap.
              </p>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {user && (
                  <button
                    type="button"
                    onClick={() => setShowLeaderboard(true)}
                    className="rounded-lg border border-slate-700 px-4 py-2.5 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
                  >
                    Liderlik Tablosu
                  </button>
                )}
              </div>

              {screen === 'level_complete' ? (
                <button
                  type="button"
                  onClick={() => startCampaignAtLevel(levelIndex + 1, false)}
                  className="flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400"
                >
                  <Play className="h-4 w-4" />
                  <span>Sonraki Bölüm</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => startCampaignAtLevel(0, true)}
                  className="flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Yeniden Oyna</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Defeated Screen */}
      {screen === 'defeated' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#06090f]/90 p-4">
          <div className="w-full max-w-md rounded-xl border border-rose-500/40 bg-[#101520] p-7 text-center shadow-2xl">
            <h2 className="text-2xl font-bold text-rose-400">Kalkan Tükendi</h2>
            <p className="mt-2 text-sm text-slate-300">
              Güvenlik droneları kalkanını aştı. Siperlerin arkasında kalarak droneları temizle ve
              terminalleri tekrar dene.
            </p>
            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setScreen('menu')}
                className="rounded-lg border border-slate-700 px-4 py-2.5 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800"
              >
                Ana Menü
              </button>
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.loadLevel(currentLevel, levelIndex, hud.score, false);
                  enterArena();
                }}
                className="flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Bölümü Tekrar Dene</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Badge Unlock Toast */}
      {newBadgeToast && (
        <div className="fixed top-20 right-4 z-50 flex items-center gap-2.5 rounded-lg border border-amber-500/50 bg-[#141a26] px-4 py-3 text-xs font-semibold text-amber-300 shadow-xl">
          <Award className="h-4 w-4 text-amber-400" />
          <span>{newBadgeToast}</span>
        </div>
      )}

      {/* Python Coding Terminal Overlay */}
      {activeTerminalIndex !== null && currentLevel.tasks[activeTerminalIndex] && (
        <PythonTerminalModal
          task={currentLevel.tasks[activeTerminalIndex]}
          alreadySolved={hud.solvedTaskIds.includes(currentLevel.tasks[activeTerminalIndex].id)}
          onSolved={handleTaskSolved}
          onClose={handleCloseTerminal}
        />
      )}

      {/* Auth Modal */}
      {showAuth && (
        <AuthModal
          user={user}
          onAuthChange={handleAuthChange}
          onClose={() => {
            setShowAuth(false);
            if (screen === 'playing' && activeTerminalIndex === null) {
              engineRef.current?.setPaused(false);
            }
          }}
        />
      )}

      {/* Leaderboard Modal (Only visible for signed-in users) */}
      {showLeaderboard && user && (
        <LeaderboardModal
          currentUserId={user.id}
          onClose={() => {
            setShowLeaderboard(false);
            if (screen === 'playing' && activeTerminalIndex === null) {
              engineRef.current?.setPaused(false);
            }
          }}
        />
      )}

      {/* Badges Modal */}
      {showBadges && (
        <BadgesModal
          unlockedBadgeIds={allUnlockedBadges}
          onClose={() => {
            setShowBadges(false);
            if (screen === 'playing' && activeTerminalIndex === null) {
              engineRef.current?.setPaused(false);
            }
          }}
        />
      )}
    </div>
  );
}
