'use client';

import { Trophy, RefreshCw } from 'lucide-react';
import type { LeaderboardRow } from '@/lib/types';

interface LeaderboardPanelProps {
  rows: LeaderboardRow[];
  currentUserId?: string;
  onRefresh: () => void;
}

export function LeaderboardPanel({ rows, currentUserId, onRefresh }: LeaderboardPanelProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
          <Trophy className="h-4 w-4" />
          Live Leaderboard
        </div>
        <button
          onClick={onRefresh}
          className="flex items-center gap-1 rounded-lg border border-slate-700/70 bg-navy-900 px-2 py-1 text-[11px] font-medium text-slate-300 transition hover:border-live/50 hover:text-live"
        >
          <RefreshCw className="h-3 w-3" />
          Refresh
        </button>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-700 bg-navy-900/50 py-10 text-center">
          <Trophy className="mx-auto mb-2 h-6 w-6 text-slate-600" />
          <p className="text-sm font-medium text-slate-300">No predictions scored yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Predict the next over to claim the #1 spot!
          </p>
        </div>
      ) : (
        <div className="scrollbar-thin max-h-[380px] space-y-2 overflow-y-auto pr-1">
          {rows.map((row) => {
            const isMe = currentUserId && row.userId === currentUserId;
            const rankStyle =
              row.rank === 1
                ? 'bg-amber-400 text-navy-950'
                : row.rank === 2
                  ? 'bg-slate-300 text-navy-950'
                  : row.rank === 3
                    ? 'bg-amber-700 text-white'
                    : 'bg-navy-800 text-slate-300';

            return (
              <div
                key={row.userId}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 transition ${
                  isMe
                    ? 'border-live/50 bg-live/10'
                    : 'border-slate-800 bg-navy-900/75 hover:border-slate-700'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-extrabold ${rankStyle}`}
                  >
                    {row.rank}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-white">
                      {row.name}
                      {isMe && (
                        <span className="ml-1.5 rounded bg-live/20 px-1.5 py-0.5 text-[10px] font-bold text-live">
                          YOU
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {row.exactHits} exact • {row.adjacentHits} adj • {row.scoredPredictions}/
                      {row.totalPredictions} scored
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-lg font-black text-live tabular-nums">
                    {row.totalPoints}
                  </div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">pts</div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
