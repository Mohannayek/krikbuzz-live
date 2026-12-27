const express = require('express');
const { getDBStatus } = require('../config/db');
const { isAIAvailable } = require('../services/aiService');
const { getSimulatorStatus } = require('../services/simulator');
const { getWSStats } = require('../services/wsHub');
const env = require('../config/env');

const router = express.Router();

router.get('/', (_req, res) => {
  const db = getDBStatus();
  res.json({
    status: db.connected ? 'ok' : 'degraded',
    service: 'krikbuzz-live',
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    db: db.state,
    dbMode: db.mode,
    ai: {
      configured: isAIAvailable(),
      commentaryModel: env.geminiModel,
      askModel: env.geminiAskModel,
    },
    simulator: getSimulatorStatus(env.demoMatchId),
    websocket: getWSStats(),
  });
});

module.exports = router;
