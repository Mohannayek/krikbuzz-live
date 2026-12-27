export type UserRole = 'fan' | 'admin';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt?: string;
}

export interface TeamInfo {
  name: string;
  shortName: string;
  color: string;
}

export interface PlayerStat {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  isOut: boolean;
}

export interface BowlerStat {
  name: string;
  legalBalls: number;
  runsConceded: number;
  wickets: number;
  extras: number;
}

export interface SimulatorStatus {
  running: boolean;
  matchId: string;
  intervalMs: number;
}

export interface MatchSummary {
  id: string;
  matchId: string;
  title: string;
  venue: string;
  format: string;
  maxOvers: number;
  teamA: TeamInfo;
  teamB: TeamInfo;
  status: 'live' | 'paused' | 'completed';
  round: number;
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  currentOverNumber: number;
  ballsInCurrentOver: number;
  runRate: number;
  requiredRunRate: number | null;
  target: number | null;
  runsNeeded: number | null;
  ballsRemaining: number;
  extras: {
    wides: number;
    noballs: number;
    byes: number;
    legbyes: number;
    total: number;
  };
  firstInningsSummary?: {
    team: string | null;
    runs: number;
    wickets: number;
    legalBalls: number;
    overs: string;
  };
  lastSeq: number;
  striker: PlayerStat | null;
  nonStriker: PlayerStat | null;
  currentBowler: BowlerStat | null;
  lastResult: string | null;
  resultBanner: string | null;
  isDemo: boolean;
  simulator?: SimulatorStatus;
  updatedAt?: string;
}

export interface BallEvent {
  id: string;
  matchId: string;
  seq: number;
  round: number;
  innings: number;
  overNumber: number;
  ballInOver: number;
  overLabel: string;
  battingTeam: string;
  bowlingTeam: string;
  batter: string;
  nonStriker: string;
  bowler: string;
  runsOffBat: number;
  extraRuns: number;
  totalRuns: number;
  runs: number;
  extraType: 'none' | 'wide' | 'noball' | 'bye' | 'legbye';
  isLegal: boolean;
  isWicket: boolean;
  wicketType: string;
  dismissedBatter: string | null;
  eventCode: string;
  commentary: string;
  aiCommentary: string | null;
  aiCommentarySource: 'pending' | 'gemini' | 'fallback';
  scoreAfter: {
    runs: number;
    wickets: number;
    legalBalls: number;
    overs: string;
    runRate: number;
  };
  createdAt?: string;
}

export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface PredictionRecord {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  round: number;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  status: 'pending' | 'scored';
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  points: number;
  scoredAt: string | null;
  createdAt?: string;
}

export interface LeaderboardRow {
  rank: number;
  userId: string;
  name: string;
  totalPoints: number;
  totalPredictions: number;
  scoredPredictions: number;
  exactHits: number;
  adjacentHits: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  message: string;
  moderationStatus: string;
  moderationSource: 'gemini' | 'local';
  createdAt: string;
}

export interface AskResponse {
  matchId: string;
  question: string;
  answer: string;
  sufficientData: boolean;
  aiUsed: boolean;
  aiFallback: boolean;
  sources: string[];
  snapshot: {
    score: string;
    overs: string;
    runRate: number;
    totalBallsRecorded: number;
  };
}
