'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { apiFetch, getWebSocketUrl } from './api';
import type { BallEvent, ChatMessage, LeaderboardRow, MatchSummary } from './types';

export type SocketStatus = 'connecting' | 'replaying' | 'live' | 'reconnecting' | 'error';

export function useMatchSocket(matchId: string) {
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);
  const [socketStatus, setSocketStatus] = useState<SocketStatus>('connecting');
  const [lastSeq, setLastSeq] = useState<number>(0);
  const [lastBallFlash, setLastBallFlash] = useState<number>(0);
  const [banner, setBanner] = useState<string | null>(null);
  const [overScoredNotice, setOverScoredNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const lastSeqRef = useRef(0);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const disposedRef = useRef(false);

  const refreshMeta = useCallback(async () => {
    try {
      const [matchRes, lbRes, chatRes] = await Promise.all([
        apiFetch<{ match: MatchSummary }>(`/api/matches/${matchId}`),
        apiFetch<{ leaderboard: LeaderboardRow[] }>(`/api/matches/${matchId}/leaderboard`),
        apiFetch<{ messages: ChatMessage[] }>(`/api/matches/${matchId}/chat?limit=60`),
      ]);
      if (disposedRef.current) return;
      setMatch(matchRes.match);
      setLeaderboard(lbRes.leaderboard);
      setChatMessages(chatRes.messages);
    } catch (err: any) {
      if (!disposedRef.current) {
        setError(err?.message || 'Failed to load match state');
      }
    }
  }, [matchId]);

  useEffect(() => {
    disposedRef.current = false;
    lastSeqRef.current = 0;
    setBalls([]);
    setLastSeq(0);
    setError(null);

    refreshMeta();

    const connect = () => {
      if (disposedRef.current) return;
      const since = lastSeqRef.current;
      setSocketStatus(since > 0 ? 'reconnecting' : 'connecting');

      const wsUrl = getWebSocketUrl(matchId, since);
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposedRef.current) {
          ws.close();
          return;
        }
        reconnectAttemptsRef.current = 0;
        setSocketStatus('replaying');
        setError(null);
      };

      ws.onmessage = (event) => {
        if (disposedRef.current) return;
        let msg: any;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === 'hello') {
          if (msg.match) setMatch(msg.match);
          return;
        }

        if (msg.type === 'synced') {
          setSocketStatus('live');
          if (typeof msg.lastSeq === 'number' && msg.lastSeq > lastSeqRef.current) {
            lastSeqRef.current = msg.lastSeq;
            setLastSeq(msg.lastSeq);
          }
          // Refresh authoritative match summary after replay
          apiFetch<{ match: MatchSummary }>(`/api/matches/${matchId}`)
            .then((r) => {
              if (!disposedRef.current) setMatch(r.match);
            })
            .catch(() => {});
          return;
        }

        if (msg.type === 'ball' && msg.ball) {
          const incoming: BallEvent = msg.ball;
          if (incoming.seq <= lastSeqRef.current) return;
          lastSeqRef.current = incoming.seq;
          setLastSeq(incoming.seq);

          setBalls((prev) => {
            if (prev.some((b) => b.seq === incoming.seq)) return prev;
            const next = [...prev, incoming];
            // Keep most recent 250 balls in memory for smooth rendering
            return next.length > 250 ? next.slice(-250) : next;
          });

          if (msg.match) {
            setMatch(msg.match);
          } else {
            setMatch((prev) =>
              prev
                ? {
                    ...prev,
                    runs: incoming.scoreAfter.runs,
                    wickets: incoming.scoreAfter.wickets,
                    legalBalls: incoming.scoreAfter.legalBalls,
                    overs: incoming.scoreAfter.overs,
                    runRate: incoming.scoreAfter.runRate,
                    lastSeq: incoming.seq,
                    lastResult: incoming.eventCode,
                    currentOverNumber: Math.floor(incoming.scoreAfter.legalBalls / 6) + 1,
                  }
                : prev
            );
          }

          if (!msg.replayed) {
            setLastBallFlash(Date.now());
          }
          return;
        }

        if (msg.type === 'commentary') {
          setBalls((prev) =>
            prev.map((b) =>
              b.seq === msg.seq
                ? {
                    ...b,
                    aiCommentary: msg.commentary,
                    aiCommentarySource: msg.source || 'fallback',
                  }
                : b
            )
          );
          return;
        }

        if (msg.type === 'chat' && msg.message) {
          setChatMessages((prev) => {
            if (prev.some((m) => m.id === msg.message.id)) return prev;
            const next = [...prev, msg.message];
            return next.length > 100 ? next.slice(-100) : next;
          });
          return;
        }

        if (msg.type === 'over_scored') {
          if (Array.isArray(msg.leaderboard)) {
            setLeaderboard(msg.leaderboard);
          }
          setOverScoredNotice(
            `Over ${msg.over} (Inn ${msg.innings}) scored: ${msg.actualRuns} runs (${msg.actualBucket})`
          );
          setTimeout(() => {
            if (!disposedRef.current) setOverScoredNotice(null);
          }, 5000);
          return;
        }

        if (msg.type === 'match_transition') {
          if (msg.match) setMatch(msg.match);
          if (msg.banner) {
            setBanner(msg.banner);
            setTimeout(() => {
              if (!disposedRef.current) setBanner(null);
            }, 6000);
          }
          return;
        }

        if (msg.type === 'error') {
          setError(msg.error || 'WebSocket error');
          setSocketStatus('error');
        }
      };

      ws.onclose = () => {
        if (disposedRef.current) return;
        setSocketStatus('reconnecting');
        const delay = Math.min(8000, 1000 * Math.pow(1.5, reconnectAttemptsRef.current));
        reconnectAttemptsRef.current += 1;
        reconnectTimerRef.current = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        // onclose will handle reconnect
      };
    };

    connect();

    return () => {
      disposedRef.current = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [matchId, refreshMeta]);

  return {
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
    refreshMeta,
  };
}
