const { WebSocketServer, WebSocket } = require('ws');
const Match = require('../models/Match');
const Ball = require('../models/Ball');

// Map<matchId, Set<ClientEntry>>
const rooms = new Map();
let wss = null;

function getRoom(matchId) {
  if (!rooms.has(matchId)) {
    rooms.set(matchId, new Set());
  }
  return rooms.get(matchId);
}

function safeSend(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch (err) {
      console.warn('[WS] Failed to send payload:', err.message);
    }
  }
  return false;
}

function formatBallMessage(ball, replayed = false) {
  return {
    type: 'ball',
    matchId: ball.matchId,
    seq: ball.seq,
    replayed,
    ball,
  };
}

function broadcastBall(matchId, ball, matchSummary = null) {
  const room = rooms.get(matchId);
  if (!room || room.size === 0) return;

  for (const client of room) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;

    if (client.state === 'replaying') {
      // Buffer while MongoDB replay query is in-flight so no live ball is lost or out of order
      client.buffer.push(ball);
    } else if (client.state === 'live') {
      if (ball.seq > client.lastSentSeq) {
        safeSend(client.ws, {
          ...formatBallMessage(ball, false),
          ...(matchSummary ? { match: matchSummary } : {}),
        });
        client.lastSentSeq = ball.seq;
      }
    }
  }
}

function broadcastEvent(matchId, payload) {
  const room = rooms.get(matchId);
  if (!room || room.size === 0) return;

  for (const client of room) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;
    if (client.state === 'live') {
      safeSend(client.ws, payload);
    } else if (client.state === 'replaying') {
      client.eventBuffer.push(payload);
    }
  }
}

function attachWebSocketServer(httpServer) {
  if (wss) return wss;

  wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const host = req.headers.host || 'localhost';
      const url = new URL(req.url || '/', `http://${host}`);
      if (url.pathname === '/ws') {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req, url);
        });
      }
      // Leave other upgrade paths (e.g., Next.js HMR /_next/webpack-hmr) unhandled for Next.js
    } catch (err) {
      socket.destroy();
    }
  });

  wss.on('connection', async (ws, _req, parsedUrl) => {
    const matchId = (parsedUrl.searchParams.get('matchId') || 'demo').trim();
    const rawSince = parsedUrl.searchParams.get('since');
    const since =
      rawSince !== null && rawSince !== '' ? Number.parseInt(rawSince, 10) : 0;

    if (!Number.isInteger(since) || since < 0) {
      safeSend(ws, {
        type: 'error',
        code: 'INVALID_SINCE',
        error: 'Query parameter "since" must be a non-negative integer.',
      });
      ws.close(1008, 'Invalid since parameter');
      return;
    }

    // 1. Register client IMMEDIATELY in 'replaying' mode BEFORE any await
    const client = {
      ws,
      matchId,
      state: 'replaying',
      lastSentSeq: since,
      buffer: [],
      eventBuffer: [],
      closed: false,
    };

    const room = getRoom(matchId);
    room.add(client);

    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('close', () => {
      client.closed = true;
      room.delete(client);
      if (room.size === 0) rooms.delete(matchId);
    });

    ws.on('error', () => {
      client.closed = true;
      room.delete(client);
      if (room.size === 0) rooms.delete(matchId);
    });

    try {
      const match = await Match.findOne({ matchId });
      if (!match) {
        safeSend(ws, {
          type: 'error',
          code: 'MATCH_NOT_FOUND',
          error: `Match "${matchId}" not found.`,
        });
        ws.close(1008, 'Match not found');
        return;
      }

      // 2. Fetch all missed deliveries strictly after `since`, ordered by seq ASC
      const missedDocs = await Ball.find({ matchId, seq: { $gt: since } })
        .sort({ seq: 1 })
        .lean(false);

      if (client.closed || ws.readyState !== WebSocket.OPEN) return;

      safeSend(ws, {
        type: 'hello',
        matchId,
        since,
        replayCount: missedDocs.length,
        match: match.toSummaryJSON(),
      });

      // 3. Replay historical balls in strict ascending seq order
      for (const doc of missedDocs) {
        if (client.closed || ws.readyState !== WebSocket.OPEN) return;
        const ball = doc.toPublicJSON();
        if (ball.seq > client.lastSentSeq) {
          safeSend(ws, formatBallMessage(ball, true));
          client.lastSentSeq = ball.seq;
        }
      }

      // 4. Synchronously drain live buffer (dedup + sort) and flip to 'live' with NO await in between
      if (client.buffer.length > 0) {
        client.buffer.sort((a, b) => a.seq - b.seq);
        for (const bufferedBall of client.buffer) {
          if (bufferedBall.seq > client.lastSentSeq) {
            safeSend(ws, formatBallMessage(bufferedBall, false));
            client.lastSentSeq = bufferedBall.seq;
          }
        }
        client.buffer.length = 0;
      }

      // Flush queued non-ball live events
      if (client.eventBuffer.length > 0) {
        for (const evt of client.eventBuffer) {
          safeSend(ws, evt);
        }
        client.eventBuffer.length = 0;
      }

      client.state = 'live';
      safeSend(ws, {
        type: 'synced',
        matchId,
        lastSeq: client.lastSentSeq,
      });
    } catch (err) {
      console.error('[WS] Replay error:', err.message);
      if (ws.readyState === WebSocket.OPEN) {
        safeSend(ws, { type: 'error', code: 'REPLAY_ERROR', error: 'Failed to replay deliveries.' });
        ws.close(1011, 'Replay error');
      }
    }
  });

  // Heartbeat ping every 30s to clean up dead sockets
  const interval = setInterval(() => {
    if (!wss) return;
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30000);
  interval.unref?.();

  wss.on('close', () => clearInterval(interval));

  console.log('[WS] WebSocket server attached at /ws');
  return wss;
}

function getWSStats() {
  const counts = {};
  let total = 0;
  for (const [matchId, room] of rooms.entries()) {
    counts[matchId] = room.size;
    total += room.size;
  }
  return { totalConnections: total, rooms: counts };
}

module.exports = {
  attachWebSocketServer,
  broadcastBall,
  broadcastEvent,
  getWSStats,
};
