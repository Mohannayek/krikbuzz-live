'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  Play,
  Pause,
  Zap,
  Activity,
  Database,
  Sparkles,
  Radio,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { useAuth } from '@/lib/auth';
import { apiFetch, ApiError } from '@/lib/api';
import type { BallEvent, MatchSummary } from '@/lib/types';

interface HealthData {
  status: string;
  uptime: number;
  db: string;
  dbMode: string;
  ai: { configured: boolean; commentaryModel: string; askModel: string };
  simulator: { running: boolean; matchId: string; intervalMs: number };
  websocket: { totalConnections: number; rooms: Record<string, number> };
}

export default function AdminPage() {
  const { user, token, loading } = useAuth();
  const [health, setHealth] = useState<HealthData | null>(null);
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [recentBalls, setRecentBalls] = useState<BallEvent[]>([]);
  const [intervalMs, setIntervalMs] = useState(3000);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [h, m] = await Promise.all([
        apiFetch<HealthData>('/api/health'),
        apiFetch<{ match: MatchSummary }>('/api/matches/demo'),
      ]);
      const sinceSeq = Math.max(0, (m.match.lastSeq || 0) - 12);
      const b = await apiFetch<{ balls: BallEvent[] }>(
        `/api/matches/demo/balls?since=${sinceSeq}&limit=20`
      );
      setHealth(h);
      setMatch(m.match);
      setIntervalMs(h.simulator.intervalMs);
      setRecentBalls(b.balls.slice(-12).reverse());
    } catch {
      // ignore transient
    }
  }, []);

  useEffect(() => {
    loadData();
    const id = setInterval(loadData, 4000);
    return () => clearInterval(id);
  }, [loadData]);

  const runAction = async (action: 'ball' | 'start' | 'stop') => {
    if (!token) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<any>('/api/matches/demo/simulate', {
        method: 'POST',
        token,
        body: JSON.stringify(
          action === 'start' ? { action: 'start', intervalMs } : { action }
        ),
      });
      setNotice({
        type: 'ok',
        text:
          action === 'ball'
            ? `Simulated ball #${res.ball.seq}: ${res.ball.eventCode} (${res.ball.overLabel})`
            : action === 'start'
              ? `Auto simulator started (${intervalMs}ms interval)`
              : 'Auto simulator paused.',
      });
      await loadData();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Admin action failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-stadium-grid">
      <Navbar />
      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-400/15 ring-1 ring-amber-400/40">
              <ShieldCheck className="h-6 w-6 text-amber-300" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Admin Match Control</h1>
              <p className="text-xs text-slate-400">
                Server-side RBAC enforced on POST /api/matches/demo/simulate
              </p>
            </div>
          </div>
          <Link
            href="/"
            className="rounded-lg border border-slate-700 bg-navy-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-live/50 hover:text-live"
          >
            Back to Live Match
          </Link>
        </div>

        {/* Health tiles */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="glass-card rounded-xl p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Database className="h-3.5 w-3.5 text-live" /> Database
            </div>
            <div className="mt-1.5 text-lg font-bold capitalize text-white">
              {health?.db || '...'}
            </div>
            <div className="text-[11px] text-slate-400">Mode: {health?.dbMode || '—'}</div>
          </div>
          <div className="glass-card rounded-xl p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Radio className="h-3.5 w-3.5 text-live" /> Simulator
            </div>
            <div
              className={`mt-1.5 text-lg font-bold ${
                health?.simulator.running ? 'text-live' : 'text-amber-300'
              }`}
            >
              {health?.simulator.running ? 'Running' : 'Paused'}
            </div>
            <div className="text-[11px] text-slate-400">
              Interval: {health?.simulator.intervalMs || 3000}ms
            </div>
          </div>
          <div className="glass-card rounded-xl p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Activity className="h-3.5 w-3.5 text-sky-400" /> WebSockets
            </div>
            <div className="mt-1.5 font-mono text-lg font-bold text-white">
              {health?.websocket.totalConnections ?? 0}
            </div>
            <div className="text-[11px] text-slate-400">Active clients</div>
          </div>
          <div className="glass-card rounded-xl p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" /> Gemini AI
            </div>
            <div className="mt-1.5 text-lg font-bold text-white">
              {health?.ai.configured ? 'Connected' : 'Fallback'}
            </div>
            <div className="truncate text-[11px] text-slate-400">
              {health?.ai.configured ? health.ai.commentaryModel : 'Set GEMINI_API_KEY'}
            </div>
          </div>
        </div>

        {/* Controls */}
        <div className="glass-card rounded-2xl p-5">
          {!loading && (!user || user.role !== 'admin') ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-amber-500/40 bg-amber-500/5 py-10 text-center">
              <AlertCircle className="mb-2 h-7 w-7 text-amber-400" />
              <h2 className="text-base font-bold text-white">Admin Access Required</h2>
              <p className="mt-1 max-w-md text-xs text-slate-400">
                Sign in with an admin account to trigger deliveries or start/stop the demo simulator.
              </p>
              <Link
                href="/login"
                className="mt-4 rounded-xl bg-live px-5 py-2 text-xs font-bold text-navy-950 hover:bg-live-dim"
              >
                Go to Login
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                    Demo Match Controls
                  </h2>
                  <p className="text-xs text-slate-400">
                    {match
                      ? `${match.battingTeam} ${match.runs}/${match.wickets} (${match.overs} ov) • seq #${match.lastSeq}`
                      : 'Loading match...'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-navy-950 px-2.5 py-1.5 text-xs">
                    <span className="text-slate-400">Interval (ms)</span>
                    <input
                      type="number"
                      min={1000}
                      max={15000}
                      step={500}
                      value={intervalMs}
                      onChange={(e) => setIntervalMs(Number(e.target.value))}
                      className="w-20 bg-transparent font-mono font-bold text-white outline-none"
                    />
                  </div>
                  <button
                    onClick={() => runAction('ball')}
                    disabled={busy}
                    className="flex items-center gap-1.5 rounded-xl bg-live px-4 py-2 text-xs font-bold text-navy-950 hover:bg-live-dim disabled:opacity-50"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    Bowl Next Ball
                  </button>
                  <button
                    onClick={() => runAction('start')}
                    disabled={busy}
                    className="flex items-center gap-1.5 rounded-xl border border-live/40 bg-live/15 px-3.5 py-2 text-xs font-bold text-live hover:bg-live/25 disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Start Auto
                  </button>
                  <button
                    onClick={() => runAction('stop')}
                    disabled={busy}
                    className="flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/25 disabled:opacity-50"
                  >
                    <Pause className="h-3.5 w-3.5" />
                    Pause
                  </button>
                </div>
              </div>

              {notice && (
                <div
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                    notice.type === 'ok'
                      ? 'border-live/30 bg-live/10 text-live'
                      : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                  }`}
                >
                  {notice.type === 'ok' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  )}
                  <span>{notice.text}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Recent deliveries audit table */}
        <div className="glass-card overflow-hidden rounded-2xl">
          <div className="border-b border-slate-700/60 px-5 py-3.5 text-xs font-bold uppercase tracking-wider text-white">
            Recent Persisted Deliveries (MongoDB)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-navy-900/90 text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Seq</th>
                  <th className="px-4 py-2.5">Over</th>
                  <th className="px-4 py-2.5">Event</th>
                  <th className="px-4 py-2.5">Matchup</th>
                  <th className="px-4 py-2.5">Score</th>
                  <th className="px-4 py-2.5">AI Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {recentBalls.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      No deliveries recorded yet.
                    </td>
                  </tr>
                ) : (
                  recentBalls.map((b) => (
                    <tr key={b.seq} className="hover:bg-navy-800/40">
                      <td className="px-4 py-2.5 font-mono font-bold text-live">#{b.seq}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-300">
                        I{b.innings} • {b.overLabel}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-bold text-white">
                        {b.eventCode}
                      </td>
                      <td className="px-4 py-2.5 text-slate-300">
                        {b.bowler} → {b.batter}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-200">
                        {b.scoreAfter.runs}/{b.scoreAfter.wickets} ({b.scoreAfter.overs})
                      </td>
                      <td className="px-4 py-2.5 capitalize text-slate-400">
                        {b.aiCommentarySource}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
}
