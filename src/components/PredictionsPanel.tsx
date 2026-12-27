'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { Lock, CheckCircle2, Clock, Target, AlertCircle } from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { BallEvent, MatchSummary, PredictionBucket, PredictionRecord } from '@/lib/types';

interface PredictionsPanelProps {
  match: MatchSummary;
  balls: BallEvent[];
  overScoredNotice: string | null;
}

const BUCKETS: { value: PredictionBucket; label: string; desc: string }[] = [
  { value: '0-5', label: '0–5', desc: 'Quiet over' },
  { value: '6-10', label: '6–10', desc: 'Balanced' },
  { value: '11+', label: '11+', desc: 'Big over' },
];

export function PredictionsPanel({ match, balls, overScoredNotice }: PredictionsPanelProps) {
  const { user, token } = useAuth();
  const hasBallInCurrentOver =
    match.ballsInCurrentOver > 0 ||
    balls.some(
      (b) =>
        b.round === match.round &&
        b.innings === match.innings &&
        b.overNumber === match.currentOverNumber
    );
  const nextOpenOver = Math.min(
    match.maxOvers,
    hasBallInCurrentOver ? match.currentOverNumber + 1 : match.currentOverNumber
  );

  const [innings, setInnings] = useState<number>(match.innings);
  const [over, setOver] = useState<number>(nextOpenOver);
  const [bucket, setBucket] = useState<PredictionBucket>('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  useEffect(() => {
    setInnings(match.innings);
  }, [match.innings]);

  useEffect(() => {
    if (over < nextOpenOver && innings === match.innings) {
      setOver(nextOpenOver);
    }
  }, [nextOpenOver, over, innings, match.innings]);

  const loadMyPredictions = useCallback(async () => {
    if (!token) {
      setMyPredictions([]);
      return;
    }
    setLoadingList(true);
    try {
      const res = await apiFetch<{ predictions: PredictionRecord[] }>(
        `/api/matches/${match.matchId}/predictions/me`,
        { token }
      );
      setMyPredictions(res.predictions);
    } catch {
      // ignore silently
    } finally {
      setLoadingList(false);
    }
  }, [match.matchId, token]);

  useEffect(() => {
    loadMyPredictions();
  }, [loadMyPredictions, overScoredNotice]);

  const isSelectedOverLocked =
    innings < match.innings ||
    (innings === match.innings &&
      (over <= Math.floor(match.legalBalls / 6) ||
        (over === match.currentOverNumber && hasBallInCurrentOver)));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/matches/${match.matchId}/predictions`, {
        method: 'POST',
        token,
        body: JSON.stringify({ innings, over, bucket }),
      });
      setFeedback({
        type: 'ok',
        text: `Locked in "${bucket}" for Innings ${innings}, Over ${over}!`,
      });
      await loadMyPredictions();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to submit prediction';
      setFeedback({ type: 'err', text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-700/60 bg-navy-900/70 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-live">
            <Target className="h-4 w-4" />
            Predict Runs in an Over
          </div>
          <span className="text-[11px] text-slate-400">10 pts exact • 3 pts adj</span>
        </div>

        {!user ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-700 bg-navy-950/60 p-5 text-center">
            <p className="text-sm text-slate-300">
              Sign in to lock your over predictions and climb the live leaderboard.
            </p>
            <div className="mt-3 flex justify-center gap-2">
              <Link
                href="/login"
                className="rounded-lg bg-live px-4 py-1.5 text-xs font-bold text-navy-950 hover:bg-live-dim"
              >
                Login
              </Link>
              <Link
                href="/signup"
                className="rounded-lg border border-slate-700 px-4 py-1.5 text-xs font-semibold text-slate-200 hover:bg-navy-800"
              >
                Create Account
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Innings
                </label>
                <select
                  value={innings}
                  onChange={(e) => setInnings(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 text-sm font-medium text-white outline-none focus:border-live"
                >
                  <option value={1}>Innings 1 {match.innings > 1 ? '(Done)' : ''}</option>
                  <option value={2}>Innings 2</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Over #
                </label>
                <input
                  type="number"
                  min={1}
                  max={match.maxOvers}
                  value={over}
                  onChange={(e) => setOver(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-sm font-semibold text-white outline-none focus:border-live"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Runs Bucket
              </label>
              <div className="grid grid-cols-3 gap-2">
                {BUCKETS.map((b) => (
                  <button
                    key={b.value}
                    type="button"
                    onClick={() => setBucket(b.value)}
                    className={`rounded-xl border px-2 py-2.5 text-center transition ${
                      bucket === b.value
                        ? 'border-live bg-live/15 text-white ring-1 ring-live/40'
                        : 'border-slate-700/80 bg-navy-950 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="font-mono text-base font-extrabold">{b.label}</div>
                    <div className="text-[10px] text-slate-400">{b.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {isSelectedOverLocked && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                Over {over} (Inn {innings}) has started and may be locked. Try Over {nextOpenOver}+.
              </div>
            )}

            {feedback && (
              <div
                className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                  feedback.type === 'ok'
                    ? 'border-live/30 bg-live/10 text-live'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                }`}
              >
                {feedback.type === 'ok' ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-live py-2.5 text-sm font-bold text-navy-950 transition hover:bg-live-dim disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : `Lock Prediction for Over ${over}`}
            </button>
          </form>
        )}
      </div>

      {/* Personal prediction history */}
      {user && (
        <div>
          <div className="mb-2 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>Your Picks</span>
            <span className="font-mono text-[11px]">{myPredictions.length}</span>
          </div>
          {loadingList && myPredictions.length === 0 ? (
            <div className="py-4 text-center text-xs text-slate-500">Loading picks...</div>
          ) : myPredictions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 py-6 text-center text-xs text-slate-500">
              No predictions submitted yet.
            </div>
          ) : (
            <div className="scrollbar-thin max-h-56 space-y-2 overflow-y-auto pr-1">
              {myPredictions.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-navy-900/60 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-white">
                      Inn {p.innings} • Over {p.over}{' '}
                      <span className="ml-1 rounded bg-navy-800 px-1.5 py-0.5 font-mono text-[11px] text-live">
                        {p.bucket}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {p.status === 'scored'
                        ? `Actual: ${p.actualRuns} runs (${p.actualBucket})`
                        : 'Pending over completion'}
                    </div>
                  </div>
                  <div className="text-right">
                    {p.status === 'scored' ? (
                      <span
                        className={`font-mono text-sm font-extrabold ${
                          p.points === 10
                            ? 'text-live'
                            : p.points === 3
                              ? 'text-amber-300'
                              : 'text-slate-500'
                        }`}
                      >
                        +{p.points}
                      </span>
                    ) : (
                      <Clock className="h-4 w-4 text-slate-500" />
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
