const bcrypt = require('bcryptjs');
const Match = require('../models/Match');
const Ball = require('../models/Ball');
const User = require('../models/User');
const env = require('../config/env');

const TEAMS = {
  teamA: {
    name: 'India Legends',
    shortName: 'IND',
    color: '#00E676',
    batters: [
      'Aarav Sharma',
      'Vikram Iyer',
      'Rohan Verma',
      'Kabir Nair',
      'Dev Patel',
      'Arjun Rao',
      'Siddharth Joshi',
      'Nikhil Kapoor',
      'Karan Malhotra',
      'Yash Kulkarni',
      'Pranav Singh',
    ],
    bowlers: [
      'Pranav Singh',
      'Yash Kulkarni',
      'Karan Malhotra',
      'Nikhil Kapoor',
      'Dev Patel',
    ],
  },
  teamB: {
    name: 'Australia XI',
    shortName: 'AUS',
    color: '#FBBF24',
    batters: [
      'Liam Cooper',
      'Noah Hayes',
      'Ethan Brooks',
      'Lucas Grant',
      'Jack Mitchell',
      'Oliver Reid',
      'Mason Clark',
      'Henry Turner',
      'Sam Fletcher',
      'Leo Bennett',
      'Max Hughes',
    ],
    bowlers: [
      'Max Hughes',
      'Leo Bennett',
      'Sam Fletcher',
      'Henry Turner',
      'Mason Clark',
    ],
  },
};

function getRosterByTeamName(name) {
  if (name === TEAMS.teamA.name) return TEAMS.teamA;
  return TEAMS.teamB;
}

function initialPlayer(name) {
  return { name, runs: 0, balls: 0, fours: 0, sixes: 0, isOut: false };
}

function initialBowler(name) {
  return { name, legalBalls: 0, runsConceded: 0, wickets: 0, extras: 0 };
}

async function ensureDemoMatch() {
  const matchId = env.demoMatchId;
  let match = await Match.findOne({ matchId });
  if (!match) {
    match = await Match.create({
      matchId,
      title: 'India Legends vs Australia XI — Live T20 Demo',
      venue: 'M. Chinnaswamy Stadium, Bengaluru',
      format: 'T20',
      maxOvers: 20,
      teamA: {
        name: TEAMS.teamA.name,
        shortName: TEAMS.teamA.shortName,
        color: TEAMS.teamA.color,
      },
      teamB: {
        name: TEAMS.teamB.name,
        shortName: TEAMS.teamB.shortName,
        color: TEAMS.teamB.color,
      },
      status: 'live',
      round: 1,
      innings: 1,
      battingTeam: TEAMS.teamA.name,
      bowlingTeam: TEAMS.teamB.name,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      extras: { wides: 0, noballs: 0, byes: 0, legbyes: 0, total: 0 },
      striker: initialPlayer(TEAMS.teamA.batters[0]),
      nonStriker: initialPlayer(TEAMS.teamA.batters[1]),
      currentBowler: initialBowler(TEAMS.teamB.bowlers[0]),
      nextBatterIndex: 2,
      bowlerIndex: 0,
      lastSeq: 0,
      isDemo: true,
    });
    console.log(`[Match] Created permanent demo match "${matchId}".`);
  }
  return match;
}

async function ensureSeedAdmin() {
  if (!env.adminEmail || !env.adminPassword) return;
  const existing = await User.findOne({ email: env.adminEmail });
  if (existing) {
    if (existing.role !== 'admin') {
      existing.role = 'admin';
      await existing.save();
    }
    return;
  }
  const passwordHash = await bcrypt.hash(env.adminPassword, 10);
  await User.create({
    name: env.adminName,
    email: env.adminEmail,
    passwordHash,
    role: 'admin',
  });
  console.log(`[Auth] Seeded admin account: ${env.adminEmail}`);
}

async function getMatchStatsForAsk(matchId) {
  const match = await Match.findOne({ matchId });
  if (!match) return null;

  const balls = await Ball.find({ matchId, round: match.round })
    .sort({ seq: 1 })
    .lean();

  const batterMap = new Map();
  const bowlerMap = new Map();
  const overMap = new Map();
  const wicketsList = [];
  let fours = 0;
  let sixes = 0;

  for (const b of balls) {
    // Batters
    if (!batterMap.has(b.batter)) {
      batterMap.set(b.batter, {
        name: b.batter,
        team: b.battingTeam,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
      });
    }
    const bat = batterMap.get(b.batter);
    bat.runs += b.runsOffBat;
    if (b.extraType !== 'wide') {
      bat.balls += 1;
    }
    if (b.runsOffBat === 4) {
      bat.fours += 1;
      fours += 1;
    }
    if (b.runsOffBat === 6) {
      bat.sixes += 1;
      sixes += 1;
    }
    if (b.isWicket) {
      const dismissedName = b.dismissedBatter || b.batter;
      if (!batterMap.has(dismissedName)) {
        batterMap.set(dismissedName, {
          name: dismissedName,
          team: b.battingTeam,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          isOut: true,
        });
      } else {
        batterMap.get(dismissedName).isOut = true;
      }
      wicketsList.push({
        innings: b.innings,
        overLabel: b.overLabel,
        batter: dismissedName,
        bowler: b.bowler,
        wicketType: b.wicketType,
      });
    }

    // Bowlers
    if (!bowlerMap.has(b.bowler)) {
      bowlerMap.set(b.bowler, {
        name: b.bowler,
        team: b.bowlingTeam,
        legalBalls: 0,
        runsConceded: 0,
        wickets: 0,
      });
    }
    const bowl = bowlerMap.get(b.bowler);
    if (b.isLegal) bowl.legalBalls += 1;
    if (b.extraType !== 'bye' && b.extraType !== 'legbye') {
      bowl.runsConceded += b.totalRuns;
    }
    if (b.isWicket && b.wicketType !== 'runout') {
      bowl.wickets += 1;
    }

    // Over breakdown
    const overKey = `${b.innings}-${b.overNumber}`;
    if (!overMap.has(overKey)) {
      overMap.set(overKey, {
        innings: b.innings,
        overNumber: b.overNumber,
        battingTeam: b.battingTeam,
        runs: 0,
        wickets: 0,
        balls: 0,
      });
    }
    const ov = overMap.get(overKey);
    ov.runs += b.totalRuns;
    if (b.isWicket) ov.wickets += 1;
    ov.balls += 1;
  }

  const topBatters = Array.from(batterMap.values())
    .map((p) => ({
      ...p,
      strikeRate: p.balls > 0 ? Number(((p.runs / p.balls) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls)
    .slice(0, 8);

  const topBowlers = Array.from(bowlerMap.values())
    .map((p) => ({
      ...p,
      overs: `${Math.floor(p.legalBalls / 6)}.${p.legalBalls % 6}`,
      economy: p.legalBalls > 0 ? Number((p.runsConceded / (p.legalBalls / 6)).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy)
    .slice(0, 8);

  const overs = Array.from(overMap.values()).sort((a, b) => b.runs - a.runs);
  const highestOver = overs[0] || null;

  const summary = match.toSummaryJSON();
  return {
    matchId: match.matchId,
    title: match.title,
    round: match.round,
    current: {
      innings: summary.innings,
      battingTeam: summary.battingTeam,
      bowlingTeam: summary.bowlingTeam,
      runs: summary.runs,
      wickets: summary.wickets,
      legalBalls: summary.legalBalls,
      overs: summary.overs,
      runRate: summary.runRate,
      target: summary.target,
      runsNeeded: summary.runsNeeded,
      ballsRemaining: summary.ballsRemaining,
      requiredRunRate: summary.requiredRunRate,
      extras: summary.extras,
    },
    firstInningsSummary: summary.firstInningsSummary,
    totalBallsRecorded: balls.length,
    totalWicketsRecorded: wicketsList.length,
    boundaries: { fours, sixes, totalBoundaries: fours + sixes },
    highestOver,
    topBatters,
    topBowlers,
    recentWickets: wicketsList.slice(-8).reverse(),
    lastBalls: balls.slice(-10).reverse().map((b) => ({
      seq: b.seq,
      innings: b.innings,
      overLabel: b.overLabel,
      batter: b.batter,
      bowler: b.bowler,
      eventCode: b.eventCode,
      totalRuns: b.totalRuns,
      isWicket: b.isWicket,
    })),
  };
}

module.exports = {
  TEAMS,
  getRosterByTeamName,
  initialPlayer,
  initialBowler,
  ensureDemoMatch,
  ensureSeedAdmin,
  getMatchStatsForAsk,
};
