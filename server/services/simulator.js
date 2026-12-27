const Match = require('../models/Match');
const Ball = require('../models/Ball');
const env = require('../config/env');
const {
  getRosterByTeamName,
  initialPlayer,
  initialBowler,
  TEAMS,
} = require('./matchService');
const { broadcastBall, broadcastEvent } = require('./wsHub');
const { generateBallCommentary, buildFallbackCommentary } = require('./aiService');
const { scoreCompletedOver } = require('./predictionService');

const simulatorState = {
  timers: new Map(),      // matchId -> Interval handle
  intervals: new Map(),   // matchId -> ms
  generating: new Set(),  // matchId lock to serialize ball generation
};

function weightedPick(items) {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let r = Math.random() * total;
  for (const item of items) {
    r -= item.weight;
    if (r <= 0) return item;
  }
  return items[items.length - 1];
}

function generateDeliveryOutcome() {
  const choice = weightedPick([
    { type: 'dot', weight: 28 },
    { type: 'single', weight: 28 },
    { type: 'two', weight: 10 },
    { type: 'three', weight: 2 },
    { type: 'four', weight: 12 },
    { type: 'six', weight: 6 },
    { type: 'wicket', weight: 5 },
    { type: 'wide', weight: 4 },
    { type: 'noball', weight: 2 },
    { type: 'bye', weight: 1.5 },
    { type: 'legbye', weight: 1.5 },
  ]);

  switch (choice.type) {
    case 'dot':
      return { runsOffBat: 0, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: 'none', eventCode: '0' };
    case 'single':
      return { runsOffBat: 1, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: 'none', eventCode: '1' };
    case 'two':
      return { runsOffBat: 2, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: 'none', eventCode: '2' };
    case 'three':
      return { runsOffBat: 3, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: 'none', eventCode: '3' };
    case 'four':
      return { runsOffBat: 4, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: 'none', eventCode: '4' };
    case 'six':
      return { runsOffBat: 6, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: 'none', eventCode: '6' };
    case 'wide': {
      const extraRuns = Math.random() < 0.12 ? 2 : 1;
      return {
        runsOffBat: 0,
        extraRuns,
        extraType: 'wide',
        isLegal: false,
        isWicket: false,
        wicketType: 'none',
        eventCode: extraRuns === 1 ? 'WD' : `WD+${extraRuns - 1}`,
      };
    }
    case 'noball': {
      const runsOffBat = weightedPick([
        { v: 0, weight: 55 },
        { v: 1, weight: 25 },
        { v: 4, weight: 15 },
        { v: 6, weight: 5 },
      ]).v;
      return {
        runsOffBat,
        extraRuns: 1,
        extraType: 'noball',
        isLegal: false,
        isWicket: false,
        wicketType: 'none',
        eventCode: runsOffBat > 0 ? `NB+${runsOffBat}` : 'NB',
      };
    }
    case 'bye': {
      const extraRuns = Math.random() < 0.25 ? 2 : 1;
      return {
        runsOffBat: 0,
        extraRuns,
        extraType: 'bye',
        isLegal: true,
        isWicket: false,
        wicketType: 'none',
        eventCode: `B${extraRuns}`,
      };
    }
    case 'legbye': {
      const extraRuns = Math.random() < 0.25 ? 2 : 1;
      return {
        runsOffBat: 0,
        extraRuns,
        extraType: 'legbye',
        isLegal: true,
        isWicket: false,
        wicketType: 'none',
        eventCode: `LB${extraRuns}`,
      };
    }
    case 'wicket': {
      const wicketType = weightedPick([
        { v: 'caught', weight: 48 },
        { v: 'bowled', weight: 24 },
        { v: 'lbw', weight: 14 },
        { v: 'runout', weight: 9 },
        { v: 'stumped', weight: 5 },
      ]).v;
      return {
        runsOffBat: 0,
        extraRuns: 0,
        extraType: 'none',
        isLegal: true,
        isWicket: true,
        wicketType,
        eventCode: 'W',
      };
    }
    default:
      return { runsOffBat: 0, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: 'none', eventCode: '0' };
  }
}

async function transitionAfterBall(match) {
  const maxLegalBalls = match.maxOvers * 6;
  const targetChased = match.innings === 2 && match.target != null && match.runs >= match.target;
  const allOut = match.wickets >= 10;
  const oversComplete = match.legalBalls >= maxLegalBalls;

  if (!targetChased && !allOut && !oversComplete) {
    return null;
  }

  if (match.innings === 1) {
    const firstSummary = {
      team: match.battingTeam,
      runs: match.runs,
      wickets: match.wickets,
      legalBalls: match.legalBalls,
      overs: `${Math.floor(match.legalBalls / 6)}.${match.legalBalls % 6}`,
    };
    const newBattingTeam = match.bowlingTeam;
    const newBowlingTeam = match.battingTeam;
    const batRoster = getRosterByTeamName(newBattingTeam);
    const bowlRoster = getRosterByTeamName(newBowlingTeam);

    match.firstInningsSummary = firstSummary;
    match.target = match.runs + 1;
    match.innings = 2;
    match.battingTeam = newBattingTeam;
    match.bowlingTeam = newBowlingTeam;
    match.runs = 0;
    match.wickets = 0;
    match.legalBalls = 0;
    match.extras = { wides: 0, noballs: 0, byes: 0, legbyes: 0, total: 0 };
    match.striker = initialPlayer(batRoster.batters[0]);
    match.nonStriker = initialPlayer(batRoster.batters[1]);
    match.currentBowler = initialBowler(bowlRoster.bowlers[0]);
    match.nextBatterIndex = 2;
    match.bowlerIndex = 0;
    match.resultBanner = `Innings Break — ${newBattingTeam} need ${match.target} runs to win!`;
    return match.resultBanner;
  }

  // Innings 2 ended — record winner banner and seamlessly roll into next round (seq keeps increasing!)
  let winnerText;
  if (targetChased) {
    const wicketsLeft = Math.max(1, 10 - match.wickets);
    winnerText = `${match.battingTeam} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}! Starting Round ${match.round + 1}...`;
  } else if (match.target != null && match.runs === match.target - 1) {
    winnerText = `Match tied! Starting Round ${match.round + 1}...`;
  } else {
    const margin = Math.max(1, (match.target || 0) - 1 - match.runs);
    winnerText = `${match.bowlingTeam} won by ${margin} run${margin === 1 ? '' : 's'}! Starting Round ${match.round + 1}...`;
  }

  match.round += 1;
  match.innings = 1;
  match.battingTeam = TEAMS.teamA.name;
  match.bowlingTeam = TEAMS.teamB.name;
  match.runs = 0;
  match.wickets = 0;
  match.legalBalls = 0;
  match.extras = { wides: 0, noballs: 0, byes: 0, legbyes: 0, total: 0 };
  match.target = null;
  match.firstInningsSummary = {
    team: null,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: '0.0',
  };
  match.striker = initialPlayer(TEAMS.teamA.batters[0]);
  match.nonStriker = initialPlayer(TEAMS.teamA.batters[1]);
  match.currentBowler = initialBowler(TEAMS.teamB.bowlers[0]);
  match.nextBatterIndex = 2;
  match.bowlerIndex = 0;
  match.resultBanner = winnerText;
  return winnerText;
}

async function generateNextBall(matchId) {
  if (simulatorState.generating.has(matchId)) {
    return null;
  }
  simulatorState.generating.add(matchId);

  try {
    const match = await Match.findOne({ matchId });
    if (!match) return null;

    const batRoster = getRosterByTeamName(match.battingTeam);
    const bowlRoster = getRosterByTeamName(match.bowlingTeam);

    // Ensure players initialized
    if (!match.striker) match.striker = initialPlayer(batRoster.batters[0]);
    if (!match.nonStriker) match.nonStriker = initialPlayer(batRoster.batters[1]);
    if (!match.currentBowler) match.currentBowler = initialBowler(bowlRoster.bowlers[0]);

    const prevLegalBalls = match.legalBalls;
    const overNumber = Math.floor(prevLegalBalls / 6) + 1; // 1-indexed
    const outcome = generateDeliveryOutcome();

    const totalRuns = outcome.runsOffBat + outcome.extraRuns;
    const newLegalBalls = outcome.isLegal ? prevLegalBalls + 1 : prevLegalBalls;
    const ballInOver = outcome.isLegal
      ? ((newLegalBalls - 1) % 6) + 1
      : (prevLegalBalls % 6) + 1;
    const overLabel = outcome.isLegal
      ? `${Math.floor((newLegalBalls - 1) / 6)}.${ballInOver}`
      : `${Math.floor(prevLegalBalls / 6)}.${prevLegalBalls % 6}${outcome.extraType === 'wide' ? 'w' : 'nb'}`;

    const newRuns = match.runs + totalRuns;
    const newWickets = outcome.isWicket ? Math.min(10, match.wickets + 1) : match.wickets;
    const oversAfter = `${Math.floor(newLegalBalls / 6)}.${newLegalBalls % 6}`;
    const runRateAfter =
      newLegalBalls > 0 ? Number((newRuns / (newLegalBalls / 6)).toFixed(2)) : 0;

    const batterName = match.striker.name;
    const nonStrikerName = match.nonStriker.name;
    const bowlerName = match.currentBowler.name;
    // Self-heal seq in case a previous process crashed between Ball.create and match.save
    // or another instance briefly wrote to the same database.
    const latestBall = await Ball.findOne({ matchId }).sort({ seq: -1 }).select('seq').lean();
    const seq = Math.max(match.lastSeq || 0, latestBall?.seq || 0) + 1;
    const ballInnings = match.innings;
    const ballRound = match.round;

    // Update match score & extras
    match.lastSeq = seq;
    match.runs = newRuns;
    match.wickets = newWickets;
    match.legalBalls = newLegalBalls;
    match.lastResult = outcome.eventCode;
    match.resultBanner = null;

    if (outcome.extraRuns > 0) {
      match.extras.total += outcome.extraRuns;
      if (outcome.extraType === 'wide') match.extras.wides += outcome.extraRuns;
      if (outcome.extraType === 'noball') match.extras.noballs += outcome.extraRuns;
      if (outcome.extraType === 'bye') match.extras.byes += outcome.extraRuns;
      if (outcome.extraType === 'legbye') match.extras.legbyes += outcome.extraRuns;
    }

    // Update striker stats
    match.striker.runs += outcome.runsOffBat;
    if (outcome.extraType !== 'wide') {
      match.striker.balls += 1;
    }
    if (outcome.runsOffBat === 4) match.striker.fours += 1;
    if (outcome.runsOffBat === 6) match.striker.sixes += 1;

    // Update bowler stats
    if (outcome.isLegal) match.currentBowler.legalBalls += 1;
    if (outcome.extraType !== 'bye' && outcome.extraType !== 'legbye') {
      match.currentBowler.runsConceded += totalRuns;
    }
    if (outcome.extraType === 'wide' || outcome.extraType === 'noball') {
      match.currentBowler.extras += outcome.extraRuns;
    }
    if (outcome.isWicket && outcome.wicketType !== 'runout') {
      match.currentBowler.wickets += 1;
    }

    // Persist ball BEFORE AI commentary so live broadcast is never blocked
    const tempBallObj = {
      matchId,
      seq,
      round: ballRound,
      innings: ballInnings,
      overNumber,
      ballInOver,
      overLabel,
      battingTeam: match.battingTeam,
      bowlingTeam: match.bowlingTeam,
      batter: batterName,
      nonStriker: nonStrikerName,
      bowler: bowlerName,
      runsOffBat: outcome.runsOffBat,
      extraRuns: outcome.extraRuns,
      totalRuns,
      extraType: outcome.extraType,
      isLegal: outcome.isLegal,
      isWicket: outcome.isWicket,
      wicketType: outcome.wicketType,
      dismissedBatter: outcome.isWicket ? batterName : null,
      eventCode: outcome.eventCode,
      scoreAfter: {
        runs: newRuns,
        wickets: newWickets,
        legalBalls: newLegalBalls,
        overs: oversAfter,
        runRate: runRateAfter,
      },
    };

    const baseCommentary = buildFallbackCommentary(tempBallObj);

    let ballDoc;
    try {
      ballDoc = await Ball.create({
        ...tempBallObj,
        commentary: baseCommentary,
        aiCommentary: null,
        aiCommentarySource: 'pending',
      });
    } catch (createErr) {
      if (createErr && createErr.code === 11000) {
        // Another instance inserted this seq concurrently; advance match.lastSeq so next tick recovers
        const maxBall = await Ball.findOne({ matchId }).sort({ seq: -1 }).select('seq').lean();
        if (maxBall && maxBall.seq > match.lastSeq) {
          await Match.updateOne({ _id: match._id }, { $set: { lastSeq: maxBall.seq } });
        }
        console.warn(`[Simulator:${matchId}] Concurrent seq conflict at #${seq}; resynced to #${maxBall?.seq ?? match.lastSeq}.`);
        return null;
      }
      throw createErr;
    }

    // Advance batting/bowling rotation on match
    if (outcome.isWicket) {
      match.striker.isOut = true;
      if (match.nextBatterIndex < batRoster.batters.length) {
        match.striker = initialPlayer(batRoster.batters[match.nextBatterIndex]);
        match.nextBatterIndex += 1;
      }
    } else {
      // Rotate strike on odd runs (runsOffBat or bye/legbye)
      const rotateRuns =
        outcome.extraType === 'bye' || outcome.extraType === 'legbye'
          ? outcome.extraRuns
          : outcome.runsOffBat;
      if (rotateRuns % 2 === 1) {
        const tmp = match.striker;
        match.striker = match.nonStriker;
        match.nonStriker = tmp;
      }
    }

    const overCompleted = outcome.isLegal && newLegalBalls % 6 === 0;
    if (overCompleted) {
      // Swap strike at end of over and rotate bowler
      const tmp = match.striker;
      match.striker = match.nonStriker;
      match.nonStriker = tmp;
      match.bowlerIndex = (match.bowlerIndex + 1) % bowlRoster.bowlers.length;
      match.currentBowler = initialBowler(bowlRoster.bowlers[match.bowlerIndex]);
    }

    const transitionBanner = await transitionAfterBall(match);
    match.markModified('striker');
    match.markModified('nonStriker');
    match.markModified('currentBowler');
    match.markModified('extras');
    await match.save();

    const publicBall = ballDoc.toPublicJSON();
    const matchSummary = match.toSummaryJSON();

    // 1. Broadcast delivery IMMEDIATELY (non-blocking w.r.t. Gemini)
    broadcastBall(matchId, publicBall, matchSummary);

    if (transitionBanner) {
      broadcastEvent(matchId, {
        type: 'match_transition',
        matchId,
        banner: transitionBanner,
        match: matchSummary,
      });
    }

    // 2. Score predictions if an over completed
    if (overCompleted) {
      scoreCompletedOver(matchId, ballRound, ballInnings, overNumber).catch((err) => {
        console.error('[Predictions] Scoring error:', err.message);
      });
    }

    // 3. Fire-and-forget async AI commentary (NEVER blocks ball broadcast!)
    setImmediate(async () => {
      try {
        const aiResult = await generateBallCommentary(publicBall);
        await Ball.updateOne(
          { _id: ballDoc._id },
          {
            $set: {
              aiCommentary: aiResult.text,
              aiCommentarySource: aiResult.source,
            },
          }
        );
        broadcastEvent(matchId, {
          type: 'commentary',
          matchId,
          seq: publicBall.seq,
          commentary: aiResult.text,
          source: aiResult.source,
        });
      } catch (err) {
        console.warn('[AI] Async commentary update error:', err.message);
      }
    });

    return { ball: publicBall, match: matchSummary };
  } finally {
    simulatorState.generating.delete(matchId);
  }
}

function startSimulator(matchId = env.demoMatchId, intervalMs = env.simulatorIntervalMs) {
  const safeInterval = Math.min(15000, Math.max(1000, Number(intervalMs) || 3000));
  if (simulatorState.timers.has(matchId)) {
    clearInterval(simulatorState.timers.get(matchId));
  }

  simulatorState.intervals.set(matchId, safeInterval);
  const handle = setInterval(() => {
    generateNextBall(matchId).catch((err) => {
      console.error(`[Simulator:${matchId}] Tick error:`, err.message);
    });
  }, safeInterval);
  handle.unref?.();

  simulatorState.timers.set(matchId, handle);
  console.log(`[Simulator] Running for "${matchId}" every ${safeInterval}ms.`);
  return getSimulatorStatus(matchId);
}

function stopSimulator(matchId = env.demoMatchId) {
  const handle = simulatorState.timers.get(matchId);
  if (handle) {
    clearInterval(handle);
    simulatorState.timers.delete(matchId);
    console.log(`[Simulator] Stopped for "${matchId}".`);
  }
  return getSimulatorStatus(matchId);
}

function stopAllSimulators() {
  for (const [, handle] of simulatorState.timers.entries()) {
    clearInterval(handle);
  }
  simulatorState.timers.clear();
}

function getSimulatorStatus(matchId = env.demoMatchId) {
  return {
    running: simulatorState.timers.has(matchId),
    matchId,
    intervalMs: simulatorState.intervals.get(matchId) || env.simulatorIntervalMs,
  };
}

module.exports = {
  generateNextBall,
  startSimulator,
  stopSimulator,
  stopAllSimulators,
  getSimulatorStatus,
};
