const express = require('express');
const { z } = require('zod');
const { requireAuth } = require('../middleware/auth');
const {
  createPrediction,
  getLeaderboard,
  getUserPredictions,
} = require('../services/predictionService');

const router = express.Router({ mergeParams: true });

const predictionSchema = z.object({
  innings: z.coerce.number().int().min(1).max(2),
  over: z.coerce.number().int().min(1).max(20),
  bucket: z.enum(['0-5', '6-10', '11+']),
});

router.post('/predictions', requireAuth, async (req, res, next) => {
  try {
    const data = predictionSchema.parse(req.body);
    const prediction = await createPrediction({
      matchId: req.params.id,
      user: req.user,
      innings: data.innings,
      over: data.over,
      bucket: data.bucket,
    });
    res.status(201).json({ prediction });
  } catch (err) {
    next(err);
  }
});

router.get('/predictions/me', requireAuth, async (req, res, next) => {
  try {
    const data = await getUserPredictions(req.params.id, req.user._id);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/leaderboard', async (req, res, next) => {
  try {
    const data = await getLeaderboard(req.params.id);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
