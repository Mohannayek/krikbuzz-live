'use client';

import { useState } from 'react';
import { Sparkles, Send, AlertTriangle, Database } from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api';
import type { AskResponse } from '@/lib/types';

interface AskMatchPanelProps {
  matchId: string;
}

const SAMPLE_QUESTIONS = [
  'What is the current score and run rate?',
  'Who are the top batters?',
  'How many extras have been conceded?',
  'Which over had the most runs?',
  'What is the stadium weather?',
];

export function AskMatchPanel({ matchId }: AskMatchPanelProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<AskResponse[]>([]);
  const [error, setError] = useState<string | null>(null);

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AskResponse>(`/api/matches/${matchId}/ask`, {
        method: 'POST',
        body: JSON.stringify({ question: trimmed }),
      });
      setHistory((prev) => [res, ...prev].slice(0, 10));
      setQuestion('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to query match AI.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-[11px]">
        <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-live">
          <Sparkles className="h-3.5 w-3.5" />
          Ask the Match (Grounded AI)
        </span>
        <span className="flex items-center gap-1 text-slate-400">
          <Database className="h-3 w-3" /> MongoDB-only
        </span>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask any stat about this match..."
          className="flex-1 rounded-xl border border-slate-700 bg-navy-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 outline-none focus:border-live"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="flex items-center justify-center rounded-xl bg-live px-4 text-navy-950 transition hover:bg-live-dim disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>

      <div className="flex flex-wrap gap-1.5">
        {SAMPLE_QUESTIONS.map((sample) => (
          <button
            key={sample}
            type="button"
            disabled={loading}
            onClick={() => ask(sample)}
            className="rounded-full border border-slate-700/80 bg-navy-900 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-live/50 hover:text-live disabled:opacity-40"
          >
            {sample}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      <div className="scrollbar-thin max-h-[290px] space-y-2.5 overflow-y-auto pr-1">
        {loading && (
          <div className="rounded-xl border border-live/30 bg-live/5 px-3.5 py-3 text-xs text-live animate-pulse">
            Querying verified MongoDB match statistics...
          </div>
        )}
        {history.length === 0 && !loading && (
          <div className="rounded-xl border border-dashed border-slate-800 py-8 text-center text-xs text-slate-500">
            Answers are strictly grounded in MongoDB ball-by-ball records. Out-of-scope questions return explicit insufficient-data responses.
          </div>
        )}
        {history.map((item, idx) => (
          <div
            key={`${idx}-${item.question}`}
            className={`rounded-xl border p-3.5 text-xs ${
              item.sufficientData
                ? 'border-slate-700/70 bg-navy-900/80'
                : 'border-amber-500/35 bg-amber-500/10'
            }`}
          >
            <div className="font-semibold text-slate-300">Q: {item.question}</div>
            <p className="mt-1.5 text-sm leading-relaxed text-white">{item.answer}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px]">
              {item.sufficientData ? (
                <span className="rounded-full bg-live/15 px-2 py-0.5 font-semibold text-live">
                  Verified Data
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2 py-0.5 font-semibold text-amber-300">
                  <AlertTriangle className="h-2.5 w-2.5" />
                  Insufficient Data
                </span>
              )}
              <span className="rounded-full bg-navy-800 px-2 py-0.5 text-slate-400">
                {item.aiUsed ? 'Gemini + MongoDB' : 'MongoDB Stats Engine'}
              </span>
              <span className="font-mono text-slate-500">
                {item.snapshot.score} ({item.snapshot.overs} ov)
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
