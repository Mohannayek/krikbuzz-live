const mongoose = require('mongoose');

const playerStatSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    runs: { type: Number, default: 0 },
    balls: { type: Number, default: 0 },
    fours: { type: Number, default: 0 },
    sixes: { type: Number, default: 0 },
    isOut: { type: Boolean, default: false },
  },
  { _id: false }
);

const bowlerStatSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    legalBalls: { type: Number, default: 0 },
    runsConceded: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    extras: { type: Number, default: 0 },
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    title: { type: String, required: true },
    venue: { type: String, default: 'M. Chinnaswamy Stadium, Bengaluru' },
    format: { type: String, default: 'T20' },
    maxOvers: { type: Number, default: 20 },
    teamA: {
      name: { type: String, required: true },
      shortName: { type: String, required: true },
      color: { type: String, default: '#00E676' },
    },
    teamB: {
      name: { type: String, required: true },
      shortName: { type: String, required: true },
      color: { type: String, default: '#38BDF8' },
    },
    status: {
      type: String,
      enum: ['live', 'paused', 'completed'],
      default: 'live',
    },
    round: { type: Number, default: 1 },
    innings: { type: Number, default: 1 },
    battingTeam: { type: String, required: true },
    bowlingTeam: { type: String, required: true },
    runs: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    legalBalls: { type: Number, default: 0 },
    extras: {
      wides: { type: Number, default: 0 },
      noballs: { type: Number, default: 0 },
      byes: { type: Number, default: 0 },
      legbyes: { type: Number, default: 0 },
      total: { type: Number, default: 0 },
    },
    target: { type: Number, default: null },
    firstInningsSummary: {
      team: { type: String, default: null },
      runs: { type: Number, default: 0 },
      wickets: { type: Number, default: 0 },
      legalBalls: { type: Number, default: 0 },
      overs: { type: String, default: '0.0' },
    },
    lastSeq: { type: Number, default: 0 },
    striker: { type: playerStatSchema, default: null },
    nonStriker: { type: playerStatSchema, default: null },
    currentBowler: { type: bowlerStatSchema, default: null },
    nextBatterIndex: { type: Number, default: 2 },
    bowlerIndex: { type: Number, default: 0 },
    lastResult: { type: String, default: null },
    resultBanner: { type: String, default: null },
    isDemo: { type: Boolean, default: false },
  },
  {
    timestamps: true,
  }
);

matchSchema.methods.toSummaryJSON = function toSummaryJSON() {
  const completedOvers = Math.floor(this.legalBalls / 6);
  const ballsInCurrentOver = this.legalBalls % 6;
  const overs = `${completedOvers}.${ballsInCurrentOver}`;
  const currentOverNumber = completedOvers + 1;
  const runRate =
    this.legalBalls > 0 ? Number((this.runs / (this.legalBalls / 6)).toFixed(2)) : 0;
  const ballsRemaining = Math.max(0, this.maxOvers * 6 - this.legalBalls);
  const runsNeeded =
    this.innings === 2 && this.target != null ? Math.max(0, this.target - this.runs) : null;
  const requiredRunRate =
    runsNeeded !== null && ballsRemaining > 0
      ? Number((runsNeeded / (ballsRemaining / 6)).toFixed(2))
      : null;

  return {
    id: this.matchId,
    matchId: this.matchId,
    title: this.title,
    venue: this.venue,
    format: this.format,
    maxOvers: this.maxOvers,
    teamA: this.teamA,
    teamB: this.teamB,
    status: this.status,
    round: this.round,
    innings: this.innings,
    battingTeam: this.battingTeam,
    bowlingTeam: this.bowlingTeam,
    runs: this.runs,
    wickets: this.wickets,
    legalBalls: this.legalBalls,
    overs,
    currentOverNumber,
    ballsInCurrentOver,
    runRate,
    requiredRunRate,
    target: this.target,
    runsNeeded,
    ballsRemaining,
    extras: this.extras,
    firstInningsSummary: this.firstInningsSummary,
    lastSeq: this.lastSeq,
    striker: this.striker,
    nonStriker: this.nonStriker,
    currentBowler: this.currentBowler,
    lastResult: this.lastResult,
    resultBanner: this.resultBanner,
    isDemo: this.isDemo,
    updatedAt: this.updatedAt,
  };
};

module.exports = mongoose.models.Match || mongoose.model('Match', matchSchema);
