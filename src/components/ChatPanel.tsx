'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { Send, ShieldAlert, MessageSquare } from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { ChatMessage } from '@/lib/types';

interface ChatPanelProps {
  matchId: string;
  messages: ChatMessage[];
}

export function ChatPanel({ matchId, messages }: ChatPanelProps) {
  const { user, token } = useAuth();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ status?: number; text: string } | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || !token) return;
    setSending(true);
    setError(null);
    try {
      await apiFetch(`/api/matches/${matchId}/chat`, {
        method: 'POST',
        token,
        body: JSON.stringify({ message: trimmed }),
      });
      setText('');
    } catch (err) {
      if (err instanceof ApiError) {
        setError({
          status: err.status,
          text:
            err.status === 422
              ? `Blocked by AI moderation (422): ${err.message}`
              : err.status === 429
                ? 'Rate limited (429): Max 5 messages per 10 seconds.'
                : err.message,
        });
      } else {
        setError({ text: 'Failed to send message.' });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-[420px] flex-col">
      <div className="mb-2 flex items-center justify-between text-[11px] text-slate-400">
        <span className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-slate-300">
          <MessageSquare className="h-3.5 w-3.5 text-live" />
          Fan Chat
        </span>
        <span>Max 5 msgs / 10s • AI moderated</span>
      </div>

      <div className="scrollbar-thin flex-1 space-y-2.5 overflow-y-auto rounded-xl border border-slate-800 bg-navy-950/70 p-3">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-500">
            <MessageSquare className="mb-2 h-6 w-6 text-slate-600" />
            Be the first fan to drop a reaction!
          </div>
        ) : (
          messages.map((m) => {
            const isMine = user && m.userId === user.id;
            return (
              <div
                key={m.id}
                className={`rounded-xl px-3 py-2 text-xs ${
                  isMine
                    ? 'ml-6 border border-live/30 bg-live/10'
                    : 'mr-6 border border-slate-800 bg-navy-900/90'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-white">{m.userName}</span>
                    {m.userRole === 'admin' && (
                      <span className="rounded bg-amber-400/20 px-1 py-0.5 text-[9px] font-bold uppercase text-amber-300">
                        Admin
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[10px] text-slate-500">
                    {new Date(m.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="mt-1 break-words text-sm text-slate-200">{m.message}</p>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {error && (
        <div
          className={`mt-2 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
            error.status === 422
              ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
              : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
          }`}
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error.text}</span>
        </div>
      )}

      {!user ? (
        <div className="mt-3 flex items-center justify-between rounded-xl border border-slate-800 bg-navy-900/80 px-3.5 py-2.5 text-xs text-slate-300">
          <span>Login to join live chat</span>
          <Link
            href="/login"
            className="rounded-lg bg-live px-3 py-1 font-bold text-navy-950 hover:bg-live-dim"
          >
            Login
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSend} className="mt-3 flex gap-2">
          <input
            type="text"
            value={text}
            maxLength={400}
            onChange={(e) => setText(e.target.value)}
            placeholder="Cheer for the team..."
            className="flex-1 rounded-xl border border-slate-700 bg-navy-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 outline-none focus:border-live"
          />
          <button
            type="submit"
            disabled={sending || !text.trim()}
            className="flex items-center justify-center rounded-xl bg-live px-4 text-navy-950 transition hover:bg-live-dim disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      )}
    </div>
  );
}
