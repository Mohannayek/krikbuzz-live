const mongoose = require('mongoose');
const Match = require('../models/Match');
const Ball = require('../models/Ball');
const Prediction = require('../models/Prediction');
const { AppError } = require('../middleware/errorHandler');
const { broadcastEvent } = require('./wsHub');

const BUCKETS = ['0-5', '6-10', '11+'];

function runsToBucket(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

function scorePrediction(predictedBucket, actualBucket) {
  if (predictedBucket === actualBucket) return 10;
  const pIdx = BUCKETS.indexOf(predictedBucket);
  const aIdx = BUCKETS.indexOf(actualBucket);
  if (pIdx !== -1 && aIdx !== -1 && Math.abs(pIdx - aIdx) === 1) return 3;
  return 0;
}

async function createPrediction({ matchId, user, innings, over, bucket }) {
  const match = await Match.findOne({ matchId });
  if (!match) {
    throw new AppError(404, `Match "${matchId}" not found`, 'MATCH_NOT_FOUND');
  }

  if (over > match.maxOvers) {
    throw new AppError(
      400,
      `Over must be between 1 and ${match.maxOvers}`,
      'INVALID_OVER'
    );
  }

  // Lock rule: an over is locked once it has started (or its innings has already passed).
  // Over N starts when legalBalls of that innings >= (N - 1) * 6 + 0 AND at least 1 ball of over N has been bowled!
  if (match.innings > innings) {
    throw new AppError(
      409,
      `Innings ${innings} has already ended; predictions are locked.`,
      'OVER_LOCKED'
    );
  }

  if (match.innings === innings) {
    const existingBallInOver = await Ball.exists({
      matchId,
      round: match.round,
      innings,
      overNumber: over,
    });
    const completedOvers = Math.floor(match.legalBalls / 6);
    if (existingBallInOver || over <= completedOvers) {
      throw new AppError(
        409,
        `Over ${over} in Innings ${innings} has already started and is locked for predictions.`,
        'OVER_LOCKED'
      );
    }
  }

  const existing = await Prediction.findOne({
    matchId,
    userId: user._id,
    round: match.round,
    innings,
    over,
  });
  if (existing) {
    throw new AppError(
      409,
      `You already submitted a prediction for Innings ${innings}, Over ${over}.`,
      'DUPLICATE_PREDICTION'
    );
  }

  const doc = await Prediction.create({
    matchId,
    userId: user._id,
    userName: user.name,
    round: match.round,
    innings,
    over,
    bucket,
    status: 'pending',
  });

  return doc.toPublicJSON();
}

async function scoreCompletedOver(matchId, round, innings, overNumber) {
  const pending = await Prediction.find({
    matchId,
    round,
    innings,
    over: overNumber,
    status: 'pending',
  });

  if (pending.length === 0) return { scoredCount: 0 };

  const overBalls = await Ball.find({ matchId, round, innings, overNumber }).lean();
  const actualRuns = overBalls.reduce((sum, b) => sum + (b.totalRuns || 0), 0);
  const actualBucket = runsToBucket(actualRuns);
  const now = new Date();

  const bulkOps = pending.map((pred) => ({
    updateOne: {
      filter: { _id: pred._id },
      update: {
        $set: {
          status: 'scored',
          actualRuns,
          actualBucket,
          points: scorePrediction(pred.bucket, actualBucket),
          scoredAt: now,
        },
      },
    },
  }));

  await Prediction.bulkWrite(bulkOps);

  const leaderboard = await getLeaderboard(matchId);
  broadcastEvent(matchId, {
    type: 'over_scored',
    matchId,
    round,
    innings,
    over: overNumber,
    actualRuns,
    actualBucket,
    scoredCount: pending.length,
    leaderboard: leaderboard.leaderboard,
  });

  return { scoredCount: pending.length, actualRuns, actualBucket };
}

async function getLeaderboard(matchId) {
  const match = await Match.findOne({ matchId });
  if (!match) {
    throw new AppError(404, `Match "${matchId}" not found`, 'MATCH_NOT_FOUND');
  }

  const rows = await Prediction.aggregate([
    { $match: { matchId } },
    {
      $group: {
        _id: '$userId',
        userName: { $last: '$userName' },
        totalPoints: {
          $sum: { $cond: [{ $eq: ['$status', 'scored'] }, '$points', 0] },
        },
        totalPredictions: { $sum: 1 },
        scoredPredictions: {
          $sum: { $cond: [{ $eq: ['$status', 'scored'] }, 1, 0] },
        },
        exactHits: {
          $sum: {
            $cond: [
              { $and: [{ $eq: ['$status', 'scored'] }, { $eq: ['$points', 10] }] },
              1,
              0,
            ],
          },
        },
        adjacentHits: {
          $sum: {
            $cond: [
              { $and: [{ $eq: ['$status', 'scored'] }, { $eq: ['$points', 3] }] },
              1,
              0,
            ],
          },
        },
      },
    },
    { $sort: { totalPoints: -1, exactHits: -1, adjacentHits: -1, userName: 1 } },
    { $limit: 50 },
  ]);

  return {
    matchId,
    leaderboard: rows.map((row, idx) => ({
      rank: idx + 1,
      userId: String(row._id),
      name: row.userName,
      totalPoints: row.totalPoints,
      totalPredictions: row.totalPredictions,
      scoredPredictions: row.scoredPredictions,
      exactHits: row.exactHits,
      adjacentHits: row.adjacentHits,
    })),
    updatedAt: new Date().toISOString(),
  };
}

async function getUserPredictions(matchId, userId) {
  const match = await Match.findOne({ matchId });
  if (!match) {
    throw new AppError(404, `Match "${matchId}" not found`, 'MATCH_NOT_FOUND');
  }
  const docs = await Prediction.find({
    matchId,
    userId: new mongoose.Types.ObjectId(String(userId)),
  })
    .sort({ createdAt: -1 })
    .limit(40);

  return {
    matchId,
    round: match.round,
    predictions: docs.map((d) => d.toPublicJSON()),
  };
}

module.exports = {
  BUCKETS,
  runsToBucket,
  scorePrediction,
  createPrediction,
  scoreCompletedOver,
  getLeaderboard,
  getUserPredictions,
};
