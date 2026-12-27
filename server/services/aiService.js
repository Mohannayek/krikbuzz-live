const env = require('../config/env');

let genaiClient = null;
let genaiInitAttempted = false;

function getClient() {
  if (!env.geminiApiKey) return null;
  if (genaiInitAttempted) return genaiClient;
  genaiInitAttempted = true;
  try {
    const { GoogleGenAI } = require('@google/genai');
    genaiClient = new GoogleGenAI({ apiKey: env.geminiApiKey });
    console.log(`[AI] Gemini client initialized (commentary=${env.geminiModel}, ask=${env.geminiAskModel}).`);
  } catch (err) {
    console.error('[AI] Failed to initialize @google/genai:', err.message);
    genaiClient = null;
  }
  return genaiClient;
}

function isAIAvailable() {
  return Boolean(env.geminiApiKey && getClient());
}

async function withTimeout(promise, ms = 8000) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`AI request timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini(prompt, { model = env.geminiModel, timeoutMs = 8000 } = {}) {
  const client = getClient();
  if (!client) return null;

  const interaction = await withTimeout(
    client.interactions.create({
      model,
      input: prompt,
      store: false,
    }),
    timeoutMs
  );

  const text = (interaction && interaction.output_text ? String(interaction.output_text) : '').trim();
  return text || null;
}

// ---------- Fallback one-line commentary ----------
function buildFallbackCommentary(ball) {
  if (ball.isWicket) {
    return `BIG WICKET! ${ball.bowler} removes ${ball.dismissedBatter || ball.batter} (${ball.wicketType}) to turn the momentum!`;
  }
  if (ball.extraType === 'wide') {
    return `Strays down leg — ${ball.bowler} concedes ${ball.extraRuns} wide run${ball.extraRuns > 1 ? 's' : ''}.`;
  }
  if (ball.extraType === 'noball') {
    return `Overstepped! No-ball from ${ball.bowler}, ${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'} added.`;
  }
  if (ball.runsOffBat === 6) {
    return `MASSIVE SIX! ${ball.batter} launches ${ball.bowler} deep into the stands!`;
  }
  if (ball.runsOffBat === 4) {
    return `Cracking stroke! ${ball.batter} finds the fence off ${ball.bowler} for four.`;
  }
  if (ball.totalRuns === 0) {
    return `Tight delivery from ${ball.bowler}, dot ball building pressure on ${ball.batter}.`;
  }
  if (ball.extraType === 'bye' || ball.extraType === 'legbye') {
    return `Sneaks through for ${ball.extraRuns} ${ball.extraType}${ball.extraRuns > 1 ? 's' : ''}, keeping the board ticking.`;
  }
  return `${ball.batter} rotates strike with ${ball.totalRuns} run${ball.totalRuns > 1 ? 's' : ''} off ${ball.bowler}.`;
}

async function generateBallCommentary(ball) {
  if (!isAIAvailable()) {
    return { text: buildFallbackCommentary(ball), source: 'fallback' };
  }

  const prompt = [
    'You are a crisp T20 cricket commentator. Write exactly ONE punchy, vivid sentence (max 22 words, no quotes, no markdown) describing this delivery.',
    `Ball: ${ball.overLabel} | Innings ${ball.innings} | ${ball.batter} facing ${ball.bowler}`,
    `Event: ${ball.eventCode} | Runs off bat: ${ball.runsOffBat} | Extra: ${ball.extraType} (${ball.extraRuns}) | Wicket: ${ball.isWicket ? ball.wicketType : 'no'}`,
    `Score after ball: ${ball.battingTeam} ${ball.scoreAfter.runs}/${ball.scoreAfter.wickets} (${ball.scoreAfter.overs} ov, CRR ${ball.scoreAfter.runRate})`,
  ].join('\n');

  try {
    const text = await callGemini(prompt, { model: env.geminiModel, timeoutMs: 6500 });
    if (text) {
      return { text: text.replace(/^["']|["']$/g, '').split('\n')[0].trim(), source: 'gemini' };
    }
  } catch (err) {
    console.warn('[AI] Commentary generation failed, using fallback:', err.message);
  }

  return { text: buildFallbackCommentary(ball), source: 'fallback' };
}

// ---------- Chat Moderation (Local + Gemini) ----------
const ABUSIVE_PATTERNS = [
  /\b(fuck|fucking|fucker|motherfucker|shit|bullshit|bitch|asshole|bastard|dick|cunt|whore|slut|retard|nigger|faggot)\b/i,
  /\b(kill yourself|kys|go die|i will kill you|death threat|bomb threat)\b/i,
  /\b(chutiya|madarchod|behenchod|bhenchod|bhosdike|harami|gaandu|gandu|kamina|raand|lodu)\b/i,
];

function checkLocalModeration(message) {
  const normalized = message.replace(/[^a-zA-Z0-9\s]/g, ' ').replace(/\s+/g, ' ');
  for (const re of ABUSIVE_PATTERNS) {
    if (re.test(message) || re.test(normalized)) {
      return { allowed: false, reason: 'Abusive or hateful language detected.', source: 'local' };
    }
  }
  return { allowed: true, reason: null, source: 'local' };
}

async function moderateChatMessage(message) {
  // Fast deterministic check first (guarantees HTTP 422 on clear abuse even without Gemini key)
  const local = checkLocalModeration(message);
  if (!local.allowed) return local;

  if (!isAIAvailable()) {
    return local;
  }

  const prompt = [
    'You are a strict live-sports chat moderator.',
    'Classify the following fan chat message as ALLOW or BLOCK.',
    'BLOCK if it contains profanity, hate speech, harassment, slurs, sexual abuse, threats, violence, or severe toxicity.',
    'Normal sports banter (like "terrible shot", "what a choke", "bowled him!") must be ALLOWED.',
    'Reply with strictly JSON on one line: {"decision":"ALLOW"|"BLOCK","reason":"short reason"}',
    `Message: ${JSON.stringify(message)}`,
  ].join('\n');

  try {
    const raw = await callGemini(prompt, { model: env.geminiModel, timeoutMs: 4500 });
    if (raw) {
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed.decision === 'BLOCK') {
          return {
            allowed: false,
            reason: String(parsed.reason || 'Message flagged by AI moderation.'),
            source: 'gemini',
          };
        }
        if (parsed.decision === 'ALLOW') {
          return { allowed: true, reason: null, source: 'gemini' };
        }
      }
    }
  } catch (err) {
    console.warn('[AI] Moderation check failed, falling back to local filter:', err.message);
  }

  return local;
}

// ---------- Ask the Match (Strictly Grounded in MongoDB Stats) ----------
const OUT_OF_SCOPE_PATTERNS = [
  /\b(weather|temperature|humidity|wind speed|forecast|rain tomorrow|ticket|price|attendance|crowd size|salary|net worth|age of|wife|girlfriend|height|weight|birthplace|career|all[- ]time|world cup|ipl history|previous match|next match|who will win|predict the winner|odds|betting|hawk[- ]eye|ball speed|kmph|mph|pitch report|umpire name|referee|stadium capacity)\b/i,
];

function deterministicAskAnswer(question, stats) {
  const q = question.toLowerCase();

  if (OUT_OF_SCOPE_PATTERNS.some((re) => re.test(q))) {
    return {
      sufficientData: false,
      answer:
        'Insufficient data: this match database only stores live ball-by-ball records for the current fixture (scores, overs, wickets, extras, batters, and bowlers) and does not contain external or historical details such as weather, career records, attendance, ball speed, or future predictions.',
    };
  }

  if (stats.totalBallsRecorded === 0) {
    return {
      sufficientData: false,
      answer: 'Insufficient data: no deliveries have been recorded for this match yet.',
    };
  }

  if (/\b(run rate|crr|scoring rate)\b/.test(q)) {
    let ans = `${stats.current.battingTeam} are scoring at a current run rate of ${stats.current.runRate} (${stats.current.runs}/${stats.current.wickets} in ${stats.current.overs} overs).`;
    if (stats.current.requiredRunRate !== null) {
      ans += ` Required run rate is ${stats.current.requiredRunRate} (${stats.current.runsNeeded} needed from ${stats.current.ballsRemaining} balls).`;
    }
    return { sufficientData: true, answer: ans };
  }

  if (/\b(score|status|summary|what happened|current)\b/.test(q)) {
    let ans = `${stats.current.battingTeam} are ${stats.current.runs}/${stats.current.wickets} after ${stats.current.overs} overs (CRR ${stats.current.runRate}, Innings ${stats.current.innings}).`;
    if (stats.current.target) {
      ans += ` Target is ${stats.current.target}; ${stats.current.runsNeeded} runs needed in ${stats.current.ballsRemaining} balls.`;
    }
    return { sufficientData: true, answer: ans };
  }

  if (/\b(wicket|wickets|out|dismiss)\b/.test(q)) {
    const recentW = stats.recentWickets.length
      ? stats.recentWickets.map((w) => `${w.batter} (${w.wicketType} b ${w.bowler} at ${w.overLabel})`).join(', ')
      : 'none so far';
    return {
      sufficientData: true,
      answer: `Total wickets in the current innings: ${stats.current.wickets} (${stats.totalWicketsRecorded} across the recorded round). Dismissals: ${recentW}.`,
    };
  }

  if (/\b(extra|extras|wide|wides|no[- ]?ball|noball|bye|leg[- ]?bye)\b/.test(q)) {
    const e = stats.current.extras;
    return {
      sufficientData: true,
      answer: `Extras conceded in the current innings total ${e.total}: ${e.wides} wides, ${e.noballs} no-balls, ${e.byes} byes, and ${e.legbyes} leg-byes.`,
    };
  }

  if (/\b(four|fours|six|sixes|boundar)\b/.test(q)) {
    return {
      sufficientData: true,
      answer: `In this round's recorded deliveries (${stats.totalBallsRecorded} balls), batters have hit ${stats.boundaries.fours} fours and ${stats.boundaries.sixes} sixes (${stats.boundaries.totalBoundaries} total boundaries).`,
    };
  }

  if (/\b(highest|most|top|best)\b.*\b(over)\b/.test(q)) {
    if (!stats.highestOver) {
      return { sufficientData: false, answer: 'Insufficient data: no overs have been recorded yet.' };
    }
    return {
      sufficientData: true,
      answer: `The highest-scoring over in this round is Innings ${stats.highestOver.innings}, Over ${stats.highestOver.overNumber} with ${stats.highestOver.runs} runs (${stats.highestOver.wickets} wicket${stats.highestOver.wickets === 1 ? '' : 's'}).`,
    };
  }

  if (/\b(batter|batsman|batters|top scorer|most runs|leading run|highest scorer)\b/.test(q)) {
    if (!stats.topBatters.length) {
      return { sufficientData: false, answer: 'Insufficient data: no batting records available yet.' };
    }
    const top = stats.topBatters
      .slice(0, 3)
      .map((b) => `${b.name} ${b.runs} (${b.balls}b, ${b.fours}x4, ${b.sixes}x6, SR ${b.strikeRate})`)
      .join('; ');
    return { sufficientData: true, answer: `Top batters from recorded match balls: ${top}.` };
  }

  if (/\b(bowler|bowlers|top wicket|most wickets|leading wicket|economy)\b/.test(q)) {
    if (!stats.topBowlers.length) {
      return { sufficientData: false, answer: 'Insufficient data: no bowling records available yet.' };
    }
    const top = stats.topBowlers
      .slice(0, 3)
      .map((b) => `${b.name} ${b.wickets}/${b.runsConceded} (${b.overs} ov, econ ${b.economy})`)
      .join('; ');
    return { sufficientData: true, answer: `Leading bowlers from recorded match balls: ${top}.` };
  }

  if (/\b(last|recent|previous)\b.*\b(ball|balls|over|delivery|deliveries)\b/.test(q)) {
    const recent = stats.lastBalls
      .slice(0, 6)
      .map((b) => `${b.overLabel}: ${b.eventCode} (${b.batter} vs ${b.bowler})`)
      .join(' | ');
    return { sufficientData: true, answer: `Last ${Math.min(6, stats.lastBalls.length)} deliveries: ${recent}.` };
  }

  // Check if user asks about a specific player name in the match
  const matchedBatter = stats.topBatters.find((b) => q.includes(b.name.toLowerCase()));
  if (matchedBatter) {
    return {
      sufficientData: true,
      answer: `${matchedBatter.name} has scored ${matchedBatter.runs} runs off ${matchedBatter.balls} balls (${matchedBatter.fours} fours, ${matchedBatter.sixes} sixes, strike rate ${matchedBatter.strikeRate})${matchedBatter.isOut ? ' — out' : ' — not out'}.`,
    };
  }
  const matchedBowler = stats.topBowlers.find((b) => q.includes(b.name.toLowerCase()));
  if (matchedBowler) {
    return {
      sufficientData: true,
      answer: `${matchedBowler.name} has bowled ${matchedBowler.overs} overs, taking ${matchedBowler.wickets} wicket${matchedBowler.wickets === 1 ? '' : 's'} for ${matchedBowler.runsConceded} runs (economy ${matchedBowler.economy}).`,
    };
  }

  if (/\b(over|overs|ball|balls|legal)\b/.test(q)) {
    return {
      sufficientData: true,
      answer: `${stats.current.overs} overs (${stats.current.legalBalls} legal balls) have been bowled in Innings ${stats.current.innings}. Total recorded deliveries in this round: ${stats.totalBallsRecorded}.`,
    };
  }

  return {
    sufficientData: false,
    answer:
      'Insufficient data to answer that exact question from the live match database. Try asking about the current score, run rate, wickets, extras, boundaries, highest-scoring over, top batters, top bowlers, or recent deliveries.',
  };
}

async function askTheMatch(question, stats) {
  const q = question.trim();

  // Short-circuit obvious out-of-scope questions so we never hallucinate even with an LLM
  if (OUT_OF_SCOPE_PATTERNS.some((re) => re.test(q))) {
    return {
      answer:
        'Insufficient data: this match database only contains live ball-by-ball records for the current fixture and does not track external, historical, weather, crowd, ball-speed, or predictive betting data.',
      sufficientData: false,
      aiUsed: false,
      aiFallback: false,
      sources: ['mongodb:matches', 'mongodb:balls'],
    };
  }

  if (stats.totalBallsRecorded === 0) {
    return {
      answer: 'Insufficient data: no deliveries have been recorded in MongoDB for this match yet.',
      sufficientData: false,
      aiUsed: false,
      aiFallback: false,
      sources: ['mongodb:balls'],
    };
  }

  if (!isAIAvailable()) {
    const det = deterministicAskAnswer(q, stats);
    return {
      ...det,
      aiUsed: false,
      aiFallback: true,
      sources: ['mongodb:matches', 'mongodb:balls'],
    };
  }

  const prompt = [
    'You are "Ask the Match", a factual cricket statistics assistant.',
    'STRICT RULES:',
    '1. Answer ONLY using the facts inside MATCH_DATA JSON below.',
    '2. NEVER invent, guess, extrapolate, or use outside cricket knowledge.',
    '3. If the question cannot be answered strictly from MATCH_DATA, set "sufficientData": false and clearly explain that there is insufficient data in the match record.',
    '4. Return ONLY valid JSON: {"sufficientData": true|false, "answer": "concise factual answer"}',
    '',
    `MATCH_DATA: ${JSON.stringify(stats)}`,
    '',
    `USER_QUESTION: ${JSON.stringify(q)}`,
  ].join('\n');

  try {
    const raw = await callGemini(prompt, { model: env.geminiAskModel, timeoutMs: 10000 });
    if (raw) {
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (typeof parsed.answer === 'string' && typeof parsed.sufficientData === 'boolean') {
          return {
            answer: parsed.answer.trim(),
            sufficientData: parsed.sufficientData,
            aiUsed: true,
            aiFallback: false,
            sources: ['mongodb:matches', 'mongodb:balls', `gemini:${env.geminiAskModel}`],
          };
        }
      }
      // Fallback if model returned plain text
      return {
        answer: raw,
        sufficientData: !/insufficient data|not available|no data/i.test(raw),
        aiUsed: true,
        aiFallback: false,
        sources: ['mongodb:matches', 'mongodb:balls', `gemini:${env.geminiAskModel}`],
      };
    }
  } catch (err) {
    console.warn('[AI] Ask the Match failed, using deterministic DB fallback:', err.message);
  }

  const det = deterministicAskAnswer(q, stats);
  return {
    ...det,
    aiUsed: false,
    aiFallback: true,
    sources: ['mongodb:matches', 'mongodb:balls'],
  };
}

module.exports = {
  isAIAvailable,
  generateBallCommentary,
  buildFallbackCommentary,
  moderateChatMessage,
  askTheMatch,
};
