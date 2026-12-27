const mongoose = require('mongoose');

const predictionSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    userName: { type: String, required: true },
    round: { type: Number, required: true, default: 1 },
    innings: { type: Number, required: true, enum: [1, 2] },
    over: { type: Number, required: true, min: 1, max: 20 },
    bucket: { type: String, required: true, enum: ['0-5', '6-10', '11+'] },
    status: { type: String, enum: ['pending', 'scored'], default: 'pending' },
    actualRuns: { type: Number, default: null },
    actualBucket: { type: String, enum: ['0-5', '6-10', '11+', null], default: null },
    points: { type: Number, default: 0 },
    scoredAt: { type: Date, default: null },
  },
  {
    timestamps: true,
  }
);

predictionSchema.index(
  { matchId: 1, userId: 1, round: 1, innings: 1, over: 1 },
  { unique: true }
);
predictionSchema.index({ matchId: 1, round: 1, innings: 1, over: 1, status: 1 });

predictionSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: String(this._id),
    matchId: this.matchId,
    userId: String(this.userId),
    userName: this.userName,
    round: this.round,
    innings: this.innings,
    over: this.over,
    bucket: this.bucket,
    status: this.status,
    actualRuns: this.actualRuns,
    actualBucket: this.actualBucket,
    points: this.points,
    scoredAt: this.scoredAt,
    createdAt: this.createdAt,
  };
};

module.exports =
  mongoose.models.Prediction || mongoose.model('Prediction', predictionSchema);
