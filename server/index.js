const http = require('http');
const express = require('express');
const cors = require('cors');
const env = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const { ensureDemoMatch, ensureSeedAdmin } = require('./services/matchService');
const { startSimulator, stopAllSimulators } = require('./services/simulator');
const { attachWebSocketServer } = require('./services/wsHub');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const healthRoutes = require('./routes/health');
const authRoutes = require('./routes/auth');
const matchRoutes = require('./routes/matches');
const predictionRoutes = require('./routes/predictions');
const chatRoutes = require('./routes/chat');
const askRoutes = require('./routes/ask');

function createExpressApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    cors({
      origin: true,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  // Exact API contract
  app.use('/api/health', healthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/matches', matchRoutes);
  app.use('/api/matches/:id', predictionRoutes);
  app.use('/api/matches/:id', chatRoutes);
  app.use('/api/matches/:id', askRoutes);

  // Unknown API routes return JSON 404 (before Next.js catch-all)
  app.use('/api', notFoundHandler);
  app.use('/api', errorHandler);

  return app;
}

async function startServer({
  port = env.port,
  withNext = process.env.DISABLE_NEXT !== 'true',
  autoStartSimulator = env.simulatorAutoStart,
} = {}) {
  await connectDB();
  await ensureDemoMatch();
  await ensureSeedAdmin();

  const app = createExpressApp();

  let nextApp = null;
  if (withNext) {
    const next = require('next');
    nextApp = next({ dev: !env.isProd });
    await nextApp.prepare();
    const handle = nextApp.getRequestHandler();
    app.all('*', (req, res) => handle(req, res));
  }

  // Fallback Express error handler
  app.use(errorHandler);

  const server = http.createServer(app);
  attachWebSocketServer(server);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '0.0.0.0', resolve);
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  console.log(`[Server] Krikbuzz Live listening on http://localhost:${actualPort}`);
  console.log(`[Server] WebSocket endpoint ready at ws://localhost:${actualPort}/ws?matchId=${env.demoMatchId}&since=0`);

  if (autoStartSimulator) {
    startSimulator(env.demoMatchId, env.simulatorIntervalMs);
  }

  const shutdown = async (signal) => {
    console.log(`\n[Server] Received ${signal}, shutting down gracefully...`);
    stopAllSimulators();
    await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
    process.exit(0);
  };

  if (require.main === module) {
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  }

  return { server, app, port: actualPort, nextApp };
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('[Server] Fatal startup error:', err);
    process.exit(1);
  });
}

module.exports = { startServer, createExpressApp };
