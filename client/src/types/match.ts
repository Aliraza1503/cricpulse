export interface FeatureImpactDetail {
  factor: string;
  delta: number;
  text: string;
}

export interface PressureInfo {
  score: number;
  label: 'Low' | 'Medium' | 'High' | 'Extreme';
}

export interface MlPrediction {
  win_prob_team_a: number;
  win_prob_team_b: number;
  momentum_score: number;
  pressure_index: PressureInfo;
  feature_impact: string[];
  feature_impact_details?: FeatureImpactDetail[];
  model_used: string;
}

export interface BallEvent {
  ballIndex: number;
  over: number;
  ballInOver: number;
  overBall: string;
  oversDisplay: string;
  innings: number;
  battingTeam: 'A' | 'B';
  runs: number;
  isWicket: boolean;
  eventType: 'DOT' | 'SINGLE' | 'DOUBLE' | 'THREE' | 'FOUR' | 'SIX' | 'WICKET';
  milestone: 'FIFTY' | 'CENTURY' | null;
  runsScored: number;
  wicketsLost: number;
  ballsBowled: number;
  target: number;
  runsNeeded: number;
  ballsRemaining: number;
  runsLast12Balls: number;
  wicketsLast12Balls: number;
  crr: number;
  rrr: number;
  runRateDiff: number;
  batter: string;
  batterRuns: number;
  batterBalls: number;
  nonStriker: string;
  bowler: string;
  commentary: string;
  overRunsSoFar: number;
  ml: MlPrediction;
  probDeltaA: number;
  probDeltaB: number;
}

export interface WormOverPoint {
  over: number;
  runsInOver: number;
  wicketsInOver: number;
  cumulativeRuns: number;
  cumulativeWickets: number;
}

export interface InningScoreEntry {
  runs: number;
  wickets: number;
  overs: number;
  inning: string;
}

export interface TeamAInfo {
  name: string;
  short: string;
  img?: string;
  color: string;
  score: number;
  wickets: number;
  overs: string;
  allScores?: InningScoreEntry[];
  worm: WormOverPoint[];
}

export interface TeamBInfo {
  name: string;
  short: string;
  img?: string;
  color: string;
  score?: number;
  wickets?: number;
  overs?: string;
  allScores?: InningScoreEntry[];
  target: number;
}

export interface MatchSummary {
  id: string;
  source?: 'simulated' | 'live-api';
  matchType?: string;
  title: string;
  subtitle: string;
  venue: string;
  teamA: Omit<TeamAInfo, 'worm'>;
  teamB: TeamBInfo;
  totalBalls: number;
}

export interface LiveMatchSummary {
  id: string;
  source: 'live-api';
  name: string;
  matchType: string;
  status: string;
  venue: string;
  dateTimeGMT: string;
  matchStarted: boolean;
  matchEnded: boolean;
  teamAInfo: { name: string; short: string; img?: string };
  teamBInfo: { name: string; short: string; img?: string };
  scores: InningScoreEntry[];
}

export interface LiveApiConfig {
  configured: boolean;
  maskedKey: string;
  provider: string;
  locked?: boolean;
  quota?: {
    hitsToday?: number;
    hitsLimit?: number;
  } | null;
}

export interface MatchSnapshot {
  matchId: string;
  source?: 'simulated' | 'live-api';
  matchType?: string;
  maxOvers?: number;
  liveStatus?: string | null;
  matchEnded?: boolean;
  title: string;
  subtitle: string;
  venue: string;
  teamA: TeamAInfo;
  teamB: TeamBInfo;
  totalBalls: number;
  currentBallIndex: number;
  isPlaying: boolean;
  speed: 1 | 2 | 5;
  mlOnline: boolean;
  pubsub: { mode: string; url: string };
  latestBall: BallEvent | null;
  currentOver: number;
  overBalls: BallEvent[];
  timeline: BallEvent[];
  savedSimulations: SavedSimulation[];
}

export interface GhostPoint {
  ballIndex: number;
  overBall: string;
  runs: number;
  isWicket: boolean;
  runsScored: number;
  wicketsLost: number;
  winProbA: number;
  winProbB: number;
  momentumScore: number;
  pressureIndex: PressureInfo;
  featureImpact: string[];
}

export interface SimulationResult {
  matchId: string;
  fromBallIndex: number;
  fromOverBall: string;
  scenarioName: string;
  baselineProbA: number;
  baselineProbB: number;
  actualFutureProbA: number;
  actualFutureProbB: number;
  simulatedProbA: number;
  simulatedProbB: number;
  deltaFromCurrentA: number;
  deltaFromCurrentB: number;
  deltaVsActualA: number;
  ghostPoints: GhostPoint[];
  savedRecord: SavedSimulation | null;
}

export interface SavedSimulation {
  id: number;
  matchId: string;
  fromBallIndex: number;
  fromOverBall: string;
  scenarioName: string;
  actualProbA: number;
  simulatedProbA: number;
  deltaA: number;
  payload: {
    ghostPoints: GhostPoint[];
    scenarioName: string;
  };
  createdAt: string;
}
