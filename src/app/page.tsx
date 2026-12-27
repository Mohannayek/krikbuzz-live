'use client';

import { useState } from 'react';
import { Target, Trophy, MessageSquare, Sparkles, Radio, AlertTriangle } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Scoreboard } from '@/components/Scoreboard';
import { BallTimeline } from '@/components/BallTimeline';
import { PredictionsPanel } from '@/components/PredictionsPanel';
import { LeaderboardPanel } from '@/components/LeaderboardPanel';
import { ChatPanel } from '@/components/ChatPanel';
import { AskMatchPanel } from '@/components/AskMatchPanel';
import { useMatchSocket } from '@/lib/useMatchSocket';
import { useAuth } from '@/lib/auth';
import { apiFetch } from '@/lib/api';
import type { LeaderboardRow } from '@/lib/types';

type SideTab = 'predict' | 'leaderboard' | 'chat' | 'ask';

export default function HomePage() {
  const matchId = 'demo';
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<SideTab>('predict');
  const {
    match,
    balls,
    chatMessages,
    leaderboard,
    setLeaderboard,
    socketStatus,
    lastSeq,
    lastBallFlash,
    banner,
    overScoredNotice,
    error,
  } = useMatchSocket(matchId);

  const handleRefreshLeaderboard = async () => {
    try {
      const res = await apiFetch<{ leaderboard: LeaderboardRow[] }>(
        `/api/matches/${matchId}/leaderboard`
      );
      setLeaderboard(res.leaderboard);
    } catch {
      // ignore
    }
  };

  const tabs: { id: SideTab; label: string; icon: typeof Target }[] = [
    { id: 'predict', label: 'Predict', icon: Target },
    { id: 'leaderboard', label: 'Board', icon: Trophy },
    { id: 'chat', label: 'Chat', icon: MessageSquare },
    { id: 'ask', label: 'Ask AI', icon: Sparkles },
  ];

  return (
    <div className="min-h-screen bg-stadium-grid">
      <Navbar socketStatus={socketStatus} lastSeq={lastSeq} />

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6 sm:py-6">
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {overScoredNotice && (
          <div className="flex items-center gap-2 rounded-xl border border-live/40 bg-live/15 px-4 py-2.5 text-sm font-semibold text-live animate-slide-in">
            <Trophy className="h-4 w-4 shrink-0" />
            <span>{overScoredNotice}</span>
          </div>
        )}

        {!match ? (
          <div className="glass-card flex flex-col items-center justify-center rounded-2xl py-24 text-center">
            <Radio className="mb-3 h-9 w-9 text-live animate-pulse" />
            <h2 className="text-lg font-bold text-white">Connecting to Krikbuzz Live...</h2>
            <p className="mt-1 text-sm text-slate-400">
              Synchronizing persistent demo match &amp; ball-by-ball replay stream
            </p>
          </div>
        ) : (
          <>
            <Scoreboard
              match={match}
              recentBalls={balls}
              lastBallFlash={lastBallFlash}
              banner={banner}
            />

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left: Live Ball-by-Ball & AI Commentary */}
              <div className="lg:col-span-7">
                <BallTimeline balls={balls} />
              </div>

              {/* Right: Interactive Companion Panel */}
              <div className="lg:col-span-5">
                <div className="glass-card flex h-full flex-col rounded-2xl p-4 sm:p-5">
                  <div className="mb-4 grid grid-cols-4 gap-1 rounded-xl bg-navy-950/90 p-1 ring-1 ring-slate-800">
                    {tabs.map((tab) => {
                      const Icon = tab.icon;
                      const active = activeTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setActiveTab(tab.id)}
                          className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-bold transition ${
                            active
                              ? 'bg-live text-navy-950 shadow-sm'
                              : 'text-slate-400 hover:bg-navy-800 hover:text-white'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex-1">
                    {activeTab === 'predict' && (
                      <PredictionsPanel
                        match={match}
                        balls={balls}
                        overScoredNotice={overScoredNotice}
                      />
                    )}
                    {activeTab === 'leaderboard' && (
                      <LeaderboardPanel
                        rows={leaderboard}
                        currentUserId={user?.id}
                        onRefresh={handleRefreshLeaderboard}
                      />
                    )}
                    {activeTab === 'chat' && (
                      <ChatPanel matchId={matchId} messages={chatMessages} />
                    )}
                    {activeTab === 'ask' && <AskMatchPanel matchId={matchId} />}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        <footer className="pb-4 pt-2 text-center text-[11px] text-slate-500">
          DEMO MATCH — Simulated cricket data &amp; fictional players generated every 3 seconds by the backend server. Not actual live match scores.
        </footer>
      </main>
    </div>
  );
}
