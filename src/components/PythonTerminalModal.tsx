import React, { useState } from 'react';
import { BookOpen, CheckCircle2, HelpCircle, Play, RotateCcw, Terminal, X, XCircle } from 'lucide-react';
import type { CodingTask } from '../types/game';
import { evaluateCodingTask, type TaskEvaluationResult } from '../game/pythonEngine';
import { soundEngine } from '../game/soundEngine';

interface PythonTerminalModalProps {
  task: CodingTask;
  alreadySolved: boolean;
  onSolved: (taskId: string, points: number, usedHint: boolean) => void;
  onClose: () => void;
}

export const PythonTerminalModal: React.FC<PythonTerminalModalProps> = ({
  task,
  alreadySolved,
  onSolved,
  onClose,
}) => {
  const [code, setCode] = useState(alreadySolved ? task.solutionCode : task.starterCode);
  const [result, setResult] = useState<TaskEvaluationResult | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [usedHint, setUsedHint] = useState(false);
  const [showConcept, setShowConcept] = useState(false);

  const handleRun = () => {
    const evalResult = evaluateCodingTask(task, code);
    setResult(evalResult);
    if (evalResult.passed) {
      soundEngine.playCodeSuccess();
      if (!alreadySolved) {
        onSolved(task.id, task.points, usedHint);
      }
    } else {
      soundEngine.playCodeError();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const updated = `${code.slice(0, start)}    ${code.slice(end)}`;
      setCode(updated);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 4;
      });
    } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleRun();
    }
  };

  const handleShowHint = () => {
    setShowHint((prev) => !prev);
    setUsedHint(true);
  };

  const lineCount = Math.max(8, code.split('\n').length);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#06090f]/92 p-4">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-700 bg-[#0e131e] shadow-2xl">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 px-6 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-cyan-400">
              <Terminal className="h-3.5 w-3.5 shrink-0" />
              <span>{task.terminalName}</span>
              <span aria-hidden="true">·</span>
              <span>{task.topicLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">+{task.points} puan</span>
            </div>
            <h2 className="mt-1 truncate text-xl font-semibold text-slate-100">{task.title}</h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 px-3 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
            <span>Arenaya Dön</span>
          </button>
        </div>

        {/* Two-column body */}
        <div className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12">
          {/* Left: Instructions & test results */}
          <div className="flex flex-col gap-5 border-b border-slate-800 p-6 lg:col-span-5 lg:border-r lg:border-b-0">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-amber-400">
                {task.kind === 'puzzle' ? 'Hikaye Bulmacası' : 'Pratik Kodlama Görevi'}
              </div>
              <p className="text-sm leading-relaxed text-slate-300">{task.storyBrief}</p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#090d16] p-4">
              <div className="text-xs font-semibold text-slate-200">Görev Talimatı</div>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-300">{task.instructions}</p>
            </div>

            {/* Concept Cheat Sheet & Hint Controls */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowConcept((v) => !v)}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800"
              >
                <BookOpen className="h-3.5 w-3.5 text-cyan-400" />
                <span>{showConcept ? 'Özeti Gizle' : 'Kavram Özeti'}</span>
              </button>
              <button
                type="button"
                onClick={handleShowHint}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800"
              >
                <HelpCircle className="h-3.5 w-3.5 text-amber-400" />
                <span>{showHint ? 'İpucunu Gizle' : 'İpucu Göster'}</span>
              </button>
            </div>

            {showConcept && (
              <div className="space-y-2 rounded-lg border border-cyan-500/30 bg-cyan-950/20 p-3.5">
                <pre className="overflow-x-auto font-mono text-xs text-cyan-300">
                  {task.conceptSummary.syntax}
                </pre>
                <p className="text-xs leading-relaxed text-slate-300">
                  {task.conceptSummary.explanation}
                </p>
              </div>
            )}

            {showHint && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-3.5 text-xs leading-relaxed text-amber-200">
                {task.hint}
              </div>
            )}

            {/* Test Cases */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-300">Test Senaryoları</div>
              <div className="space-y-2">
                {task.testCases.map((tc, idx) => {
                  const evalCase = result?.caseResults[idx];
                  return (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-800 bg-[#090d16] px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-200">{tc.description}</span>
                        {evalCase ? (
                          evalCase.passed ? (
                            <span className="flex items-center gap-1 font-semibold text-emerald-400">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Geçti
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 font-semibold text-rose-400">
                              <XCircle className="h-3.5 w-3.5" />
                              Hatalı
                            </span>
                          )
                        ) : (
                          <span className="text-slate-500">Bekliyor</span>
                        )}
                      </div>
                      <div className="mt-1.5 font-mono text-[11px] text-slate-400">
                        Beklenen: {tc.expectedOutput.join(' | ')}
                      </div>
                      {evalCase && !evalCase.passed && (
                        <div className="mt-1 font-mono text-[11px] text-rose-300">
                          {evalCase.error
                            ? `Hata: ${evalCase.error}`
                            : `Senin çıktın: ${evalCase.actual.length ? evalCase.actual.join(' | ') : '(boş)'}`}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Python Editor & Output */}
          <div className="flex flex-col p-6 lg:col-span-7">
            <div className="flex items-center justify-between pb-2.5">
              <span className="font-mono text-xs text-slate-400">solution.py · Python 3</span>
              <span className="text-xs text-slate-500">Tab: 4 boşluk · Ctrl+Enter: Çalıştır</span>
            </div>

            <div className="relative flex flex-1 overflow-hidden rounded-lg border border-slate-700 bg-[#080b12]">
              <div
                aria-hidden="true"
                className="select-none border-r border-slate-800 bg-[#0b0f18] px-3 py-3 text-right font-mono text-xs leading-6 text-slate-600 tabular-nums"
              >
                {Array.from({ length: lineCount }, (_, i) => (
                  <div key={i}>{i + 1}</div>
                ))}
              </div>
              <textarea
                value={code}
                onChange={(e) => setCode(e.target.value)}
                onKeyDown={handleKeyDown}
                spellCheck={false}
                aria-label="Python kod editörü"
                className="min-h-[260px] flex-1 resize-none bg-transparent p-3 font-mono text-sm leading-6 text-slate-100 focus:outline-none"
              />
            </div>

            {/* Result Banner */}
            {result && (
              <div
                role="status"
                className={`mt-4 flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
                  result.passed
                    ? 'border-emerald-500/40 bg-emerald-950/35 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-950/35 text-rose-200'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {result.passed ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                  ) : (
                    <XCircle className="h-5 w-5 shrink-0 text-rose-400" />
                  )}
                  <span>{result.feedback}</span>
                </div>
                {result.passed && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="shrink-0 rounded-md bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
                  >
                    Arenaya Dön
                  </button>
                )}
              </div>
            )}

            {/* Action buttons */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setCode(task.starterCode);
                  setResult(null);
                }}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Kodu Sıfırla</span>
              </button>

              <button
                type="button"
                onClick={handleRun}
                className="flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400"
              >
                <Play className="h-4 w-4" />
                <span>Kodu Çalıştır ve Doğrula</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
