const express = require('express');
const { z } = require('zod');
const { optionalAuth } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const { getMatchStatsForAsk } = require('../services/matchService');
const { askTheMatch } = require('../services/aiService');

const router = express.Router({ mergeParams: true });

const askSchema = z.object({
  question: z
    .string()
    .trim()
    .min(2, 'Question must be at least 2 characters')
    .max(300, 'Question cannot exceed 300 characters'),
});

router.post('/ask', optionalAuth, async (req, res, next) => {
  try {
    const { question } = askSchema.parse(req.body);
    const matchId = req.params.id;
    const stats = await getMatchStatsForAsk(matchId);
    if (!stats) {
      throw new AppError(404, `Match "${matchId}" not found`, 'MATCH_NOT_FOUND');
    }

    const result = await askTheMatch(question, stats);
    res.json({
      matchId,
      question,
      answer: result.answer,
      sufficientData: result.sufficientData,
      aiUsed: result.aiUsed,
      aiFallback: result.aiFallback,
      sources: result.sources,
      snapshot: {
        score: `${stats.current.runs}/${stats.current.wickets}`,
        overs: stats.current.overs,
        runRate: stats.current.runRate,
        totalBallsRecorded: stats.totalBallsRecorded,
      },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
