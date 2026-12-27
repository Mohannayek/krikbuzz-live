'use client';

import { Sparkles, Radio } from 'lucide-react';
import type { BallEvent } from '@/lib/types';

interface BallTimelineProps {
  balls: BallEvent[];
}

function badgeColor(ball: BallEvent) {
  if (ball.isWicket) return 'bg-rose-500 text-white shadow-rose-500/30';
  if (ball.runsOffBat === 6) return 'bg-live text-navy-950 shadow-live/30';
  if (ball.runsOffBat === 4) return 'bg-sky-400 text-navy-950 shadow-sky-400/30';
  if (ball.extraType !== 'none') return 'bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40';
  if (ball.totalRuns === 0) return 'bg-navy-800 text-slate-400 ring-1 ring-slate-700';
  return 'bg-navy-700 text-white ring-1 ring-slate-600';
}

export function BallTimeline({ balls }: BallTimelineProps) {
  const ordered = [...balls].reverse();

  return (
    <div className="glass-card flex h-full flex-col rounded-2xl">
      <div className="flex items-center justify-between border-b border-slate-700/60 px-5 py-4">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 text-live" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-white">
            Ball-by-Ball Commentary
          </h2>
        </div>
        <span className="rounded-full bg-navy-900 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-400 ring-1 ring-slate-700">
          {balls.length} delivered
        </span>
      </div>

      <div className="scrollbar-thin max-h-[600px] flex-1 space-y-2.5 overflow-y-auto p-4">
        {ordered.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 py-14 text-center">
            <Radio className="mb-3 h-7 w-7 text-slate-500 animate-pulse" />
            <p className="text-sm font-medium text-slate-300">
              Waiting for the next live delivery...
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Simulator bowls every 3 seconds automatically.
            </p>
          </div>
        ) : (
          ordered.map((ball, idx) => {
            const isOverEnd = ball.isLegal && ball.ballInOver === 6;
            return (
              <div
                key={ball.seq}
                className={`rounded-xl border border-slate-700/50 bg-navy-900/75 p-3.5 transition hover:border-slate-600 ${
                  idx === 0 ? 'animate-slide-in ring-1 ring-live/25' : ''
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="flex flex-col items-center gap-1 pt-0.5">
                    <span
                      className={`flex h-9 min-w-[2.25rem] items-center justify-center rounded-lg px-2 font-mono text-xs font-extrabold shadow-sm ${badgeColor(ball)}`}
                    >
                      {ball.eventCode}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-slate-400">
                      {ball.overLabel}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-slate-200">
                        {ball.bowler}{' '}
                        <span className="font-normal text-slate-500">to</span>{' '}
                        <span className="text-white">{ball.batter}</span>
                      </div>
                      <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400">
                        <span>
                          {ball.scoreAfter.runs}/{ball.scoreAfter.wickets}
                        </span>
                        <span className="rounded bg-navy-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                          seq #{ball.seq}
                        </span>
                      </div>
                    </div>

                    <p className="mt-1.5 text-sm leading-relaxed text-slate-200">
                      {ball.aiCommentary || ball.commentary}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          ball.aiCommentarySource === 'gemini'
                            ? 'bg-live/15 text-live ring-1 ring-live/30'
                            : ball.aiCommentarySource === 'fallback'
                              ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30'
                              : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        <Sparkles className="h-2.5 w-2.5" />
                        {ball.aiCommentarySource === 'gemini'
                          ? 'Gemini AI Commentary'
                          : ball.aiCommentarySource === 'fallback'
                            ? 'Live Auto Commentary'
                            : 'Generating AI line...'}
                      </span>

                      {ball.isWicket && (
                        <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-300">
                          OUT • {ball.wicketType}
                        </span>
                      )}

                      {isOverEnd && (
                        <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                          End of Over {ball.overNumber}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
