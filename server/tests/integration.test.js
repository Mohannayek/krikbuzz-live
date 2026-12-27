/**
 * Automated end-to-end integration test suite for Krikbuzz Live backend:
 * - Health endpoint
 * - Auth signup/login, duplicate signup, invalid login, role escalation prevention
 * - Admin RBAC on POST /api/matches/:id/simulate
 * - Demo match creation, ball simulation, increasing seq, accurate runs/wickets/overs/CRR
 * - WebSocket `/ws?matchId=demo&since=N` replay ordering, dedup & live delivery
 * - Predictions: lock on over start, unique per user/innings/over, 10/3/0 scoring, leaderboard
 * - Chat: persistence, 5 msgs / 10s rate limit (HTTP 429), abusive moderation (HTTP 422)
 * - Ask the Match: MongoDB-grounded factual answers & explicit insufficient-data response
 */
// Always isolate automated tests from production .env MongoDB Atlas
process.env.MONGODB_URI = '';
process.env.ALLOW_MEMORY_DB = 'true';
process.env.NODE_ENV = 'test';
process.env.GEMINI_API_KEY = '';

const assert = require('assert');
const { WebSocket } = require('ws');
const { startServer } = require('../index');
const { disconnectDB } = require('../config/db');
const { stopAllSimulators } = require('../services/simulator');
const { resetRateLimiter } = require('../services/chatService');
const Ball = require('../models/Ball');
const Prediction = require('../models/Prediction');
const env = require('../config/env');

async function req(baseUrl, path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    // ignore
  }
  return { status: res.status, data };
}

function collectWsMessages(wsUrl, waitForSynced = true, maxWaitMs = 4000) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const messages = [];
    const timer = setTimeout(() => {
      try {
        ws.close();
      } catch {}
      resolve({ ws, messages, closedEarly: false });
    }, maxWaitMs);

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      messages.push(msg);
      if (waitForSynced && msg.type === 'synced') {
        clearTimeout(timer);
        resolve({ ws, messages, closedEarly: false });
      }
    });

    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function runTests() {
  resetRateLimiter();
  console.log('--- Starting Krikbuzz Live Backend Integration Tests ---');
  const { server, port } = await startServer({
    port: 0,
    withNext: false,
    autoStartSimulator: false,
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsBase = `ws://127.0.0.1:${port}`;
  let liveSocket = null;

  try {
    // 1. Health check
    const health = await req(baseUrl, '/api/health');
    assert.strictEqual(health.status, 200);
    assert.strictEqual(health.data.status, 'ok');
    assert.strictEqual(health.data.db, 'connected');
    console.log('[PASS] GET /api/health');

    // 2. Auth signup + role escalation block + login
    const fanSignup = await req(baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: { name: 'Rohit Fan', email: 'fan1@example.com', password: 'Password123!' },
    });
    assert.strictEqual(fanSignup.status, 201);
    assert.ok(fanSignup.data.token);
    assert.strictEqual(fanSignup.data.user.role, 'fan');
    const fanToken = fanSignup.data.token;

    const fan2Signup = await req(baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: { name: 'Priya Fan', email: 'fan2@example.com', password: 'Password123!' },
    });
    assert.strictEqual(fan2Signup.status, 201);
    const fan2Token = fan2Signup.data.token;

    // Duplicate email
    const dupSignup = await req(baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: { name: 'Dup', email: 'fan1@example.com', password: 'Password123!' },
    });
    assert.strictEqual(dupSignup.status, 409);

    // Self-assigned admin blocked
    const evilAdmin = await req(baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: {
        name: 'Bad Actor',
        email: 'evil@example.com',
        password: 'Password123!',
        role: 'admin',
      },
    });
    assert.strictEqual(evilAdmin.status, 403);

    // Seeded admin login
    const adminLogin = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: env.adminEmail, password: env.adminPassword },
    });
    assert.strictEqual(adminLogin.status, 200);
    assert.strictEqual(adminLogin.data.user.role, 'admin');
    const adminToken = adminLogin.data.token;
    console.log('[PASS] Auth signup, login, duplicate 409, role escalation 403');

    // 3. RBAC on /simulate
    const noAuthSim = await req(baseUrl, '/api/matches/demo/simulate', { method: 'POST' });
    assert.strictEqual(noAuthSim.status, 401);

    const fanSim = await req(baseUrl, '/api/matches/demo/simulate', {
      method: 'POST',
      token: fanToken,
    });
    assert.strictEqual(fanSim.status, 403);
    console.log('[PASS] RBAC enforcement on POST /api/matches/demo/simulate (401/403)');

    // 4. GET /api/matches includes permanent demo match
    const matchesRes = await req(baseUrl, '/api/matches');
    assert.strictEqual(matchesRes.status, 200);
    const demoMatch = matchesRes.data.matches.find((m) => m.id === 'demo');
    assert.ok(demoMatch, 'Permanent demo match must exist');
    assert.strictEqual(demoMatch.lastSeq, 0);
    console.log('[PASS] GET /api/matches contains demo match');

    // 5. Predictions for Over 1 BEFORE it starts
    const p1 = await req(baseUrl, '/api/matches/demo/predictions', {
      method: 'POST',
      token: fanToken,
      body: { innings: 1, over: 1, bucket: '6-10' },
    });
    assert.strictEqual(p1.status, 201);
    assert.strictEqual(p1.data.prediction.bucket, '6-10');

    // Duplicate prediction for same user/innings/over rejected
    const p1Dup = await req(baseUrl, '/api/matches/demo/predictions', {
      method: 'POST',
      token: fanToken,
      body: { innings: 1, over: 1, bucket: '0-5' },
    });
    assert.strictEqual(p1Dup.status, 409);

    // Second user predicts 0-5 for Over 1
    const p2 = await req(baseUrl, '/api/matches/demo/predictions', {
      method: 'POST',
      token: fan2Token,
      body: { innings: 1, over: 1, bucket: '0-5' },
    });
    assert.strictEqual(p2.status, 201);
    console.log('[PASS] Predictions created + duplicate prevention (409)');

    // 6. Simulate 1 ball -> Over 1 is now locked!
    const ball1 = await req(baseUrl, '/api/matches/demo/simulate', {
      method: 'POST',
      token: adminToken,
    });
    assert.strictEqual(ball1.status, 201);
    assert.strictEqual(ball1.data.ball.seq, 1);

    // Attempt predicting Over 1 after it started -> 409 OVER_LOCKED
    const lockedPred = await req(baseUrl, '/api/matches/demo/predictions', {
      method: 'POST',
      token: fan2Token,
      body: { innings: 1, over: 1, bucket: '11+' },
    });
    assert.strictEqual(lockedPred.status, 409);
    assert.strictEqual(lockedPred.data.code, 'OVER_LOCKED');
    console.log('[PASS] Over lock enforced after first delivery (409 OVER_LOCKED)');

    // 7. Simulate until Over 1 completes (6 legal balls)
    let safety = 0;
    let currentMatch = ball1.data.match;
    while (currentMatch.legalBalls < 6 && safety < 25) {
      safety += 1;
      const r = await req(baseUrl, '/api/matches/demo/simulate', {
        method: 'POST',
        token: adminToken,
      });
      assert.strictEqual(r.status, 201);
      currentMatch = r.data.match;
    }
    assert.ok(currentMatch.legalBalls >= 6, 'Over 1 should complete');
    assert.strictEqual(currentMatch.overs, '1.0');

    // Wait briefly for async over scoring & AI fallback commentary
    await new Promise((r) => setTimeout(r, 300));

    // Verify balls endpoint and strict sequence / score math
    const ballsRes = await req(baseUrl, '/api/matches/demo/balls?since=0');
    assert.strictEqual(ballsRes.status, 200);
    assert.ok(ballsRes.data.balls.length >= 6);
    const totalRunsFromBalls = ballsRes.data.balls.reduce((s, b) => s + b.totalRuns, 0);
    const legalFromBalls = ballsRes.data.balls.filter((b) => b.isLegal).length;
    const wicketsFromBalls = ballsRes.data.balls.filter((b) => b.isWicket).length;
    assert.strictEqual(totalRunsFromBalls, currentMatch.runs);
    assert.strictEqual(legalFromBalls, currentMatch.legalBalls);
    assert.strictEqual(wicketsFromBalls, currentMatch.wickets);
    for (let i = 1; i < ballsRes.data.balls.length; i++) {
      assert.strictEqual(ballsRes.data.balls[i].seq, ballsRes.data.balls[i - 1].seq + 1);
    }
    console.log(
      `[PASS] Accurate scoring verified: ${currentMatch.runs}/${currentMatch.wickets} in ${currentMatch.overs} ov (CRR ${currentMatch.runRate}), ${ballsRes.data.balls.length} balls`
    );

    // 8. Verify prediction scoring (10/3/0) & leaderboard
    const scoredPreds = await Prediction.find({ matchId: 'demo', over: 1 }).lean();
    assert.strictEqual(scoredPreds.length, 2);
    for (const sp of scoredPreds) {
      assert.strictEqual(sp.status, 'scored');
      assert.strictEqual(sp.actualRuns, totalRunsFromBalls);
      assert.ok([0, 3, 10].includes(sp.points));
    }
    const lbRes = await req(baseUrl, '/api/matches/demo/leaderboard');
    assert.strictEqual(lbRes.status, 200);
    assert.strictEqual(lbRes.data.leaderboard.length, 2);
    assert.ok(lbRes.data.leaderboard[0].totalPoints >= lbRes.data.leaderboard[1].totalPoints);
    console.log(
      `[PASS] Over scoring & leaderboard verified (actual=${totalRunsFromBalls}, leader=${lbRes.data.leaderboard[0].name} ${lbRes.data.leaderboard[0].totalPoints}pts)`
    );

    // 9. Verify WebSocket replay from since=2 + live ball streaming
    const replay = await collectWsMessages(`${wsBase}/ws?matchId=demo&since=2`, true);
    liveSocket = replay.ws;
    const replayedBalls = replay.messages.filter((m) => m.type === 'ball');
    const expectedCount = ballsRes.data.balls.length - 2;
    assert.strictEqual(replayedBalls.length, expectedCount);
    for (let i = 0; i < replayedBalls.length; i++) {
      assert.strictEqual(replayedBalls[i].seq, 3 + i);
      assert.strictEqual(replayedBalls[i].type, 'ball');
      assert.strictEqual(replayedBalls[i].replayed, true);
    }
    assert.ok(replay.messages.some((m) => m.type === 'synced'));

    // Listen for next live ball on same socket
    const liveBallPromise = new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Timed out waiting for live ball')), 3000);
      liveSocket.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ball') {
          clearTimeout(t);
          resolve(msg);
        }
      });
    });

    const extraBallRes = await req(baseUrl, '/api/matches/demo/simulate', {
      method: 'POST',
      token: adminToken,
    });
    const liveMsg = await liveBallPromise;
    assert.strictEqual(liveMsg.seq, extraBallRes.data.ball.seq);
    assert.strictEqual(liveMsg.replayed, false);
    console.log(
      `[PASS] WebSocket replay (since=2 -> ${replayedBalls.length} balls in order) + live ball seq=${liveMsg.seq}`
    );

    // 10. Chat moderation (422) + rate limit (5 msgs / 10s -> 429)
    const abuseRes = await req(baseUrl, '/api/matches/demo/chat', {
      method: 'POST',
      token: fanToken,
      body: { message: 'you are a fucking idiot' },
    });
    assert.strictEqual(abuseRes.status, 422);
    assert.strictEqual(abuseRes.data.code, 'MODERATION_BLOCKED');

    // Note: rate limiter counts attempts inside 10s window -> 1 abusive already used slot 1
    for (let i = 0; i < 4; i++) {
      const okChat = await req(baseUrl, '/api/matches/demo/chat', {
        method: 'POST',
        token: fanToken,
        body: { message: `Go team! Cheer #${i + 1}` },
      });
      assert.strictEqual(okChat.status, 201);
    }
    const rateLimited = await req(baseUrl, '/api/matches/demo/chat', {
      method: 'POST',
      token: fanToken,
      body: { message: 'This 6th message should hit rate limit!' },
    });
    assert.strictEqual(rateLimited.status, 429);
    assert.strictEqual(rateLimited.data.code, 'RATE_LIMITED');
    console.log('[PASS] Chat moderation (422) + rate limit 5/10s (429)');

    // 11. Ask the Match (factual + insufficient data)
    const askScore = await req(baseUrl, '/api/matches/demo/ask', {
      method: 'POST',
      body: { question: 'What is the current score and run rate?' },
    });
    assert.strictEqual(askScore.status, 200);
    assert.strictEqual(askScore.data.sufficientData, true);
    assert.ok(askScore.data.answer.includes(`${extraBallRes.data.match.runs}`));

    const askUnknown = await req(baseUrl, '/api/matches/demo/ask', {
      method: 'POST',
      body: { question: 'What is the stadium weather temperature and ball speed in kmph?' },
    });
    assert.strictEqual(askUnknown.status, 200);
    assert.strictEqual(askUnknown.data.sufficientData, false);
    assert.match(askUnknown.data.answer, /insufficient data/i);
    console.log('[PASS] Ask the Match factual grounding & explicit insufficient-data response');

    // 12. Verify AI commentary populated (fallback or gemini) without blocking balls
    await new Promise((r) => setTimeout(r, 400));
    const commentedBalls = await Ball.countDocuments({
      matchId: 'demo',
      aiCommentary: { $ne: null },
    });
    assert.ok(commentedBalls > 0, 'Async AI commentary should populate balls');
    console.log(`[PASS] Non-blocking AI commentary populated (${commentedBalls} balls)`);

    console.log('\nALL BACKEND INTEGRATION TESTS PASSED!');
  } finally {
    if (liveSocket) {
      try {
        liveSocket.close();
      } catch {}
    }
    stopAllSimulators();
    await new Promise((r) => server.close(r));
    await disconnectDB();
  }
}

runTests().catch((err) => {
  console.error('\n[FAIL] Integration test failed:', err);
  process.exit(1);
});
