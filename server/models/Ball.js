const mongoose = require('mongoose');

const ballSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    seq: { type: Number, required: true },
    round: { type: Number, required: true, default: 1 },
    innings: { type: Number, required: true },
    overNumber: { type: Number, required: true }, // 1-indexed over (1..20)
    ballInOver: { type: Number, required: true }, // 1..6 for legal balls (or current count for extras)
    overLabel: { type: String, required: true },  // e.g. "0.1", "0.2", "1.4"
    battingTeam: { type: String, required: true },
    bowlingTeam: { type: String, required: true },
    batter: { type: String, required: true },
    nonStriker: { type: String, required: true },
    bowler: { type: String, required: true },
    runsOffBat: { type: Number, required: true, default: 0 },
    extraRuns: { type: Number, required: true, default: 0 },
    totalRuns: { type: Number, required: true, default: 0 },
    extraType: {
      type: String,
      enum: ['none', 'wide', 'noball', 'bye', 'legbye'],
      default: 'none',
    },
    isLegal: { type: Boolean, required: true, default: true },
    isWicket: { type: Boolean, required: true, default: false },
    wicketType: {
      type: String,
      enum: ['none', 'bowled', 'caught', 'lbw', 'runout', 'stumped'],
      default: 'none',
    },
    dismissedBatter: { type: String, default: null },
    eventCode: { type: String, required: true }, // "0", "1", "2", "3", "4", "6", "W", "WD", "NB", "B1", "LB2"
    commentary: { type: String, required: true },
    aiCommentary: { type: String, default: null },
    aiCommentarySource: {
      type: String,
      enum: ['pending', 'gemini', 'fallback'],
      default: 'pending',
    },
    scoreAfter: {
      runs: { type: Number, required: true },
      wickets: { type: Number, required: true },
      legalBalls: { type: Number, required: true },
      overs: { type: String, required: true },
      runRate: { type: Number, required: true },
    },
  },
  {
    timestamps: true,
  }
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, round: 1, innings: 1, overNumber: 1 });

ballSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: String(this._id),
    matchId: this.matchId,
    seq: this.seq,
    round: this.round,
    innings: this.innings,
    overNumber: this.overNumber,
    ballInOver: this.ballInOver,
    overLabel: this.overLabel,
    battingTeam: this.battingTeam,
    bowlingTeam: this.bowlingTeam,
    batter: this.batter,
    nonStriker: this.nonStriker,
    bowler: this.bowler,
    runsOffBat: this.runsOffBat,
    extraRuns: this.extraRuns,
    totalRuns: this.totalRuns,
    runs: this.totalRuns,
    extraType: this.extraType,
    isLegal: this.isLegal,
    isWicket: this.isWicket,
    wicketType: this.wicketType,
    dismissedBatter: this.dismissedBatter,
    eventCode: this.eventCode,
    commentary: this.commentary,
    aiCommentary: this.aiCommentary,
    aiCommentarySource: this.aiCommentarySource,
    scoreAfter: this.scoreAfter,
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.models.Ball || mongoose.model('Ball', ballSchema);
