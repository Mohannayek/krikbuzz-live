const express = require('express');
const { z } = require('zod');
const Match = require('../models/Match');
const Ball = require('../models/Ball');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const {
  generateNextBall,
  startSimulator,
  stopSimulator,
  getSimulatorStatus,
} = require('../services/simulator');

const router = express.Router();

const simulateSchema = z
  .object({
    action: z.enum(['ball', 'start', 'stop', 'status']).optional().default('ball'),
    intervalMs: z.number().int().min(1000).max(15000).optional(),
  })
  .optional()
  .default({ action: 'ball' });

router.get('/', async (_req, res, next) => {
  try {
    const matches = await Match.find({}).sort({ isDemo: -1, createdAt: 1 });
    res.json({
      matches: matches.map((m) => ({
        ...m.toSummaryJSON(),
        simulator: getSimulatorStatus(m.matchId),
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const match = await Match.findOne({ matchId: req.params.id });
    if (!match) {
      throw new AppError(404, `Match "${req.params.id}" not found`, 'MATCH_NOT_FOUND');
    }
    res.json({
      match: {
        ...match.toSummaryJSON(),
        simulator: getSimulatorStatus(match.matchId),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/balls', async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const match = await Match.findOne({ matchId });
    if (!match) {
      throw new AppError(404, `Match "${matchId}" not found`, 'MATCH_NOT_FOUND');
    }

    const rawSince = req.query.since;
    const since =
      rawSince !== undefined && rawSince !== '' ? Number(rawSince) : 0;

    if (!Number.isInteger(since) || since < 0) {
      throw new AppError(
        400,
        'Query parameter "since" must be a non-negative integer.',
        'INVALID_SINCE'
      );
    }

    const rawLimit = req.query.limit;
    const limit =
      rawLimit !== undefined && rawLimit !== ''
        ? Math.min(500, Math.max(1, Number(rawLimit) || 200))
        : 200;

    const ballDocs = await Ball.find({ matchId, seq: { $gt: since } })
      .sort({ seq: 1 })
      .limit(limit);

    const balls = ballDocs.map((d) => d.toPublicJSON());
    const lastSeq = balls.length > 0 ? balls[balls.length - 1].seq : since;

    res.json({
      matchId,
      since,
      count: balls.length,
      lastSeq,
      matchLastSeq: match.lastSeq,
      balls,
    });
  } catch (err) {
    next(err);
  }
});

// Admin only: control simulator or force a delivery
router.post('/:id/simulate', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const match = await Match.findOne({ matchId });
    if (!match) {
      throw new AppError(404, `Match "${matchId}" not found`, 'MATCH_NOT_FOUND');
    }

    const payload = simulateSchema.parse(req.body || {});

    if (payload.action === 'start') {
      const status = startSimulator(matchId, payload.intervalMs);
      match.status = 'live';
      await match.save();
      return res.json({ ok: true, simulator: status, match: match.toSummaryJSON() });
    }

    if (payload.action === 'stop') {
      const status = stopSimulator(matchId);
      match.status = 'paused';
      await match.save();
      return res.json({ ok: true, simulator: status, match: match.toSummaryJSON() });
    }

    if (payload.action === 'status') {
      return res.json({
        ok: true,
        simulator: getSimulatorStatus(matchId),
        match: match.toSummaryJSON(),
      });
    }

    // Default: simulate one delivery right now
    const result = await generateNextBall(matchId);
    if (!result) {
      throw new AppError(409, 'Delivery generation already in progress; try again.', 'BUSY');
    }
    return res.status(201).json({
      ok: true,
      ball: result.ball,
      match: result.match,
      simulator: getSimulatorStatus(matchId),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
