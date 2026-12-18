const { MATCHES } = require('./matches/matchScripts');
const { predictBatch, predictSingle, checkMlHealth } = require('./mlClient');
const { LiveApiClient, oversToBalls, computeTestWinProb } = require('./liveApiClient');

const BALL_CHANNEL = 'cricpulse:ball_events';
const STATE_CHANNEL = 'cricpulse:state_sync';

const OVER_PRESETS = {
  blitz: { label: 'Death-over blitz (22 runs, 0 wkts)', runs: 22, wickets: 0 },
  assault: { label: 'Power surge (16 runs, 0 wkts)', runs: 16, wickets: 0 },
  steady: { label: 'Controlled rotation (9 runs, 0 wkts)', runs: 9, wickets: 0 },
  squeeze: { label: 'Tight squeeze (4 runs, 1 wkt)', runs: 4, wickets: 1 },
  collapse: { label: 'Collapse (4 runs, 2 wkts)', runs: 4, wickets: 2 },
};

class MatchEngine {
  constructor(broker, db, io) {
    this.broker = broker;
    this.db = db;
    this.io = io;
    this.liveApi = new LiveApiClient();

    this.activeMatchId = Object.keys(MATCHES)[0];
    this.activeSource = 'simulated'; // 'simulated' | 'live-api'
    this.enrichedCache = new Map();
    this.liveHistory = new Map(); // matchId -> { rawMatch, timeline: BallEvent[] }

    this.currentBallIndex = 18;
    this.isPlaying = false;
    this.speed = 1;
    this.timer = null;
    this.livePollTimer = null;
    this.mlOnline = false;
  }

  async init() {
    await this.broker.subscribe(BALL_CHANNEL, (payload) => {
      this.io.emit('ball_update', payload);
    });
    await this.broker.subscribe(STATE_CHANNEL, (payload) => {
      this.io.emit('match_state', payload);
    });

    await this.ensureMatchEnriched(this.activeMatchId);
  }

  async ensureMatchEnriched(matchId) {
    const match = MATCHES[matchId];
    if (!match) throw new Error(`Unknown match: ${matchId}`);

    const mlHealth = await checkMlHealth();
    this.mlOnline = mlHealth.ok;

    const cached = this.enrichedCache.get(matchId);
    if (cached && (!this.mlOnline || cached.mlPowered)) {
      return cached;
    }

    const states = match.balls.map((ball, idx) => ({
      innings: 2,
      batting_team: 'B',
      runs_scored: ball.runsScored,
      wickets_lost: ball.wicketsLost,
      balls_bowled: ball.ballsBowled,
      target: ball.target,
      runs_last_12_balls: ball.runsLast12Balls,
      wickets_last_12_balls: ball.wicketsLast12Balls,
      crr: ball.crr,
      rrr: ball.rrr,
      run_rate_diff: ball.runRateDiff,
      last_ball_runs: ball.runs,
      last_ball_wicket: ball.isWicket,
      prev_win_prob_team_a: idx === 0 ? 50.0 : null,
    }));

    const predictions = await predictBatch(states);

    const enrichedBalls = match.balls.map((ball, idx) => {
      const pred = predictions[idx];
      const prevProbA = idx === 0 ? 50.0 : predictions[idx - 1].win_prob_team_a;
      const probDeltaA = Number((pred.win_prob_team_a - prevProbA).toFixed(1));
      const prevProbB = idx === 0 ? 50.0 : predictions[idx - 1].win_prob_team_b;
      const probDeltaB = Number((pred.win_prob_team_b - prevProbB).toFixed(1));

      return {
        ...ball,
        ml: pred,
        probDeltaA,
        probDeltaB,
      };
    });

    const bundle = {
      match,
      balls: enrichedBalls,
      mlPowered: this.mlOnline,
    };
    this.enrichedCache.set(matchId, bundle);
    return bundle;
  }

  getMatchesSummary() {
    return Object.values(MATCHES).map((m) => ({
      id: m.id,
      source: 'simulated',
      matchType: 't20',
      title: m.title,
      subtitle: m.subtitle,
      venue: m.venue,
      status: 'Simulated T20 Replay',
      matchStarted: true,
      matchEnded: false,
      teamA: {
        name: m.teamA.name,
        short: m.teamA.short,
        color: m.teamA.color,
        score: m.teamA.score,
        wickets: m.teamA.wickets,
        overs: m.teamA.overs,
      },
      teamB: {
        name: m.teamB.name,
        short: m.teamB.short,
        color: m.teamB.color,
        target: m.teamB.target,
      },
      totalBalls: m.balls.length,
    }));
  }

  async getAllMatchesCatalog(forceLiveRefresh = false) {
    const simulated = this.getMatchesSummary();
    let liveMatches = [];
    let liveError = null;

    if (this.liveApi.apiKey) {
      try {
        liveMatches = await this.liveApi.fetchCurrentMatches(forceLiveRefresh);
      } catch (err) {
        liveError = err.message;
      }
    }

    return {
      simulated,
      live: liveMatches,
      liveConfig: this.liveApi.getConfigStatus(),
      liveError,
      presets: OVER_PRESETS,
    };
  }

  async _evaluateLiveMatchState(rawMatch) {
    const mlHealth = await checkMlHealth();
    this.mlOnline = mlHealth.ok;

    const matchType = rawMatch.matchType || 't20';
    const isTest = matchType === 'test';
    const maxOvers = matchType === 'odi' ? 50 : matchType === 't20' || matchType === 't20i' ? 20 : 90;
    const maxBalls = maxOvers * 6;

    const scores = rawMatch.scores || [];
    const inn1 = scores[0] || { runs: 0, wickets: 0, overs: 0, inning: `${rawMatch.teamAInfo.name} Inning 1` };
    const latestScore = scores[scores.length - 1] || inn1;

    // Identify which side is currently batting
    const teamANameLower = rawMatch.teamAInfo.name.toLowerCase();
    const latestIsTeamA = latestScore.inning.toLowerCase().includes(teamANameLower);
    const currentBattingTeam = scores.length === 0 ? 'A' : latestIsTeamA ? 'A' : 'B';
    const currentInningNum = Math.max(1, scores.length);

    const ballsBowled = Math.max(1, oversToBalls(latestScore.overs));
    const crr = Number(((latestScore.runs * 6) / ballsBowled).toFixed(2));

    let target = 0;
    let rrr = 0;
    let mlPred;

    if (isTest) {
      const testCalc = computeTestWinProb(rawMatch, scores.length - 1);
      const teamASum = scores
        .filter((s) => s.inning.toLowerCase().includes(teamANameLower))
        .reduce((acc, s) => acc + s.runs, 0);
      const teamBSum = scores
        .filter((s) => !s.inning.toLowerCase().includes(teamANameLower))
        .reduce((acc, s) => acc + s.runs, 0);

      const lead = teamASum - teamBSum;
      const momentum = Math.max(-100, Math.min(100, Math.round(lead / 3)));
      const pressureScore = Number(
        Math.min(10, Math.max(1.5, 2.0 + latestScore.wickets * 0.72)).toFixed(1)
      );
      const pressureLabel =
        pressureScore < 3 ? 'Low' : pressureScore < 6 ? 'Medium' : pressureScore < 8.3 ? 'High' : 'Extreme';

      mlPred = {
        win_prob_team_a: testCalc.probA,
        win_prob_team_b: testCalc.probB,
        momentum_score: momentum,
        pressure_index: { score: pressureScore, label: pressureLabel },
        feature_impact: [
          `${lead >= 0 ? '+' : ''}${lead} run ${lead >= 0 ? 'lead' : 'deficit'} (${rawMatch.teamAInfo.short})`,
          `${10 - latestScore.wickets} wickets in hand`,
          `Session CRR ${crr.toFixed(2)}`,
        ],
        model_used: 'Test Match Lead & Wicket Model',
      };
    } else {
      // T20 or ODI
      const isChase = scores.length >= 2;
      if (isChase) {
        target = inn1.runs + 1;
        const ballsRem = Math.max(0, maxBalls - ballsBowled);
        const runsNeeded = Math.max(0, target - latestScore.runs);
        rrr = ballsRem > 0 ? Number(((runsNeeded * 6) / ballsRem).toFixed(2)) : runsNeeded > 0 ? 36 : 0;
      } else {
        rrr = matchType === 'odi' ? 5.8 : 8.25;
      }

      // Normalize ODI (300 balls) onto the 120-ball T20 ML manifold
      const scale = maxBalls > 120 ? 120 / maxBalls : 1;
      const mlInput = {
        innings: isChase ? 2 : 1,
        batting_team: currentBattingTeam,
        runs_scored: Math.round(latestScore.runs * scale),
        wickets_lost: Math.min(10, latestScore.wickets),
        balls_bowled: Math.max(1, Math.min(120, Math.round(ballsBowled * scale))),
        target: isChase ? Math.max(1, Math.round(target * scale)) : 0,
        runs_last_12_balls: Math.round(crr * 2),
        wickets_last_12_balls: 0,
        crr: Number((crr * (matchType === 'odi' ? 1.4 : 1)).toFixed(2)),
        rrr: Number((rrr * (matchType === 'odi' ? 1.4 : 1)).toFixed(2)),
        run_rate_diff: Number(((crr - rrr) * (matchType === 'odi' ? 1.4 : 1)).toFixed(2)),
      };

      mlPred = await predictSingle(mlInput);
    }

    // Build or append to live timeline when score/overs advance
    let record = this.liveHistory.get(rawMatch.id);
    if (!record) {
      record = { rawMatch, timeline: [] };
      this.liveHistory.set(rawMatch.id, record);
    }
    record.rawMatch = rawMatch;

    const prevBall = record.timeline[record.timeline.length - 1];
    const overStr = String(latestScore.overs ?? '0.0');
    const scoreChanged =
      !prevBall ||
      prevBall.runsScored !== latestScore.runs ||
      prevBall.wicketsLost !== latestScore.wickets ||
      prevBall.overBall !== overStr ||
      prevBall.innings !== currentInningNum;

    let newEventEmitted = null;
    if (scoreChanged) {
      const deltaRuns = prevBall && prevBall.innings === currentInningNum
        ? Math.max(0, latestScore.runs - prevBall.runsScored)
        : 0;
      const deltaWkts = prevBall && prevBall.innings === currentInningNum
        ? Math.max(0, latestScore.wickets - prevBall.wicketsLost)
        : 0;

      const prevProbA = prevBall ? prevBall.ml.win_prob_team_a : 50.0;
      const prevProbB = prevBall ? prevBall.ml.win_prob_team_b : 50.0;
      const overNum = Math.floor(Number(overStr) || 0);
      const ballInOver = Math.round(((Number(overStr) || 0) - overNum) * 10);

      let eventType = 'SINGLE';
      if (deltaWkts > 0) eventType = 'WICKET';
      else if (deltaRuns >= 6) eventType = 'SIX';
      else if (deltaRuns === 4) eventType = 'FOUR';
      else if (deltaRuns === 0) eventType = 'DOT';

      const ballEvent = {
        ballIndex: record.timeline.length + 1,
        over: overNum,
        ballInOver: Math.max(1, ballInOver),
        overBall: overStr,
        oversDisplay: overStr,
        innings: currentInningNum,
        battingTeam: currentBattingTeam,
        runs: deltaRuns,
        isWicket: deltaWkts > 0,
        eventType,
        milestone: null,
        runsScored: latestScore.runs,
        wicketsLost: latestScore.wickets,
        ballsBowled,
        target,
        runsNeeded: target > 0 ? Math.max(0, target - latestScore.runs) : 0,
        ballsRemaining: Math.max(0, maxBalls - ballsBowled),
        runsLast12Balls: Math.round(crr * 2),
        wicketsLast12Balls: deltaWkts,
        crr,
        rrr,
        runRateDiff: Number((crr - rrr).toFixed(2)),
        batter: latestScore.inning,
        batterRuns: latestScore.runs,
        batterBalls: ballsBowled,
        nonStriker: rawMatch.matchType.toUpperCase(),
        bowler: 'Live Feed',
        commentary: `${latestScore.inning}: ${latestScore.runs}/${latestScore.wickets} (${overStr} ov) — ${rawMatch.status}`,
        overRunsSoFar: deltaRuns,
        ml: mlPred,
        probDeltaA: Number((mlPred.win_prob_team_a - prevProbA).toFixed(1)),
        probDeltaB: Number((mlPred.win_prob_team_b - prevProbB).toFixed(1)),
      };

      record.timeline.push(ballEvent);
      newEventEmitted = ballEvent;
    }

    // Build team summaries for header & worm chart
    const teamAScores = scores.filter((s) => s.inning.toLowerCase().includes(teamANameLower));
    const teamBScores = scores.filter((s) => !s.inning.toLowerCase().includes(teamANameLower));
    const latestA = teamAScores[teamAScores.length - 1];
    const latestB = teamBScores[teamBScores.length - 1];

    const worm = scores.map((sc, idx) => ({
      over: idx + 1,
      runsInOver: sc.runs,
      wicketsInOver: sc.wickets,
      cumulativeRuns: sc.runs,
      cumulativeWickets: sc.wickets,
    }));

    const snapshot = {
      matchId: rawMatch.id,
      source: 'live-api',
      matchType,
      maxOvers,
      liveStatus: rawMatch.status,
      matchEnded: rawMatch.matchEnded,
      title: rawMatch.name,
      subtitle: `${matchType.toUpperCase()} • ${rawMatch.status}`,
      venue: rawMatch.venue,
      teamA: {
        name: rawMatch.teamAInfo.name,
        short: rawMatch.teamAInfo.short,
        img: rawMatch.teamAInfo.img,
        color: '#06b6d4',
        score: latestA?.runs ?? 0,
        wickets: latestA?.wickets ?? 0,
        overs: String(latestA?.overs ?? '0.0'),
        allScores: teamAScores,
        worm,
      },
      teamB: {
        name: rawMatch.teamBInfo.name,
        short: rawMatch.teamBInfo.short,
        img: rawMatch.teamBInfo.img,
        color: '#f59e0b',
        score: latestB?.runs ?? 0,
        wickets: latestB?.wickets ?? 0,
        overs: String(latestB?.overs ?? '0.0'),
        allScores: teamBScores,
        target,
      },
      totalBalls: record.timeline.length,
      currentBallIndex: record.timeline.length,
      isPlaying: !rawMatch.matchEnded,
      speed: 1,
      mlOnline: this.mlOnline,
      pubsub: this.broker.getStatus(),
      latestBall: record.timeline[record.timeline.length - 1] || null,
      currentOver: record.timeline[record.timeline.length - 1]?.over ?? 0,
      overBalls: [],
      timeline: record.timeline,
      savedSimulations: this.db.getSimulations(rawMatch.id),
    };

    return { snapshot, newEventEmitted };
  }

  async selectLiveMatch(matchId) {
    this.isPlaying = false;
    this._clearTimer();
    this._clearLivePoll();

    const rawMatch = await this.liveApi.fetchMatchDetail(matchId);
    if (!rawMatch) {
      throw new Error(`Live match ${matchId} not found`);
    }

    this.activeSource = 'live-api';
    this.activeMatchId = matchId;

    const { snapshot } = await this._evaluateLiveMatchState(rawMatch);
    await this.broker.publish(STATE_CHANNEL, snapshot);
    this._startLivePolling(matchId);
    return snapshot;
  }

  async refreshActiveLiveMatch() {
    if (this.activeSource !== 'live-api') {
      return this.getSnapshot();
    }
    const rawMatch = await this.liveApi.fetchMatchDetail(this.activeMatchId);
    if (!rawMatch) return this.getSnapshot();

    const { snapshot, newEventEmitted } = await this._evaluateLiveMatchState(rawMatch);
    if (newEventEmitted) {
      await this.broker.publish(BALL_CHANNEL, {
        matchId: this.activeMatchId,
        currentBallIndex: snapshot.currentBallIndex,
        totalBalls: snapshot.totalBalls,
        isPlaying: snapshot.isPlaying,
        speed: 1,
        ball: newEventEmitted,
        overBalls: [],
      });
    }
    await this.broker.publish(STATE_CHANNEL, snapshot);
    return snapshot;
  }

  _startLivePolling(matchId) {
    this._clearLivePoll();
    this.livePollTimer = setInterval(() => {
      if (this.activeSource === 'live-api' && this.activeMatchId === matchId) {
        this.refreshActiveLiveMatch().catch((err) => {
          console.warn('[LivePoll] Refresh error:', err.message);
        });
      }
    }, 15000);
  }

  _clearLivePoll() {
    if (this.livePollTimer) {
      clearInterval(this.livePollTimer);
      this.livePollTimer = null;
    }
  }

  async getSnapshot() {
    if (this.activeSource === 'live-api') {
      const cached = this.liveHistory.get(this.activeMatchId);
      if (cached) {
        const { snapshot } = await this._evaluateLiveMatchState(cached.rawMatch);
        return snapshot;
      }
    }

    const bundle = await this.ensureMatchEnriched(this.activeMatchId);
    const { match, balls } = bundle;
    const delivered = balls.slice(0, this.currentBallIndex);
    const latestBall = delivered[delivered.length - 1] || null;
    const currentOver = latestBall ? latestBall.over : 0;
    const overBalls = latestBall
      ? delivered.filter((b) => b.over === latestBall.over)
      : [];

    return {
      matchId: match.id,
      source: 'simulated',
      matchType: 't20',
      maxOvers: 20,
      liveStatus: null,
      matchEnded: false,
      title: match.title,
      subtitle: match.subtitle,
      venue: match.venue,
      teamA: match.teamA,
      teamB: match.teamB,
      totalBalls: balls.length,
      currentBallIndex: this.currentBallIndex,
      isPlaying: this.isPlaying,
      speed: this.speed,
      mlOnline: this.mlOnline,
      pubsub: this.broker.getStatus(),
      latestBall,
      currentOver,
      overBalls,
      timeline: delivered,
      savedSimulations: this.db.getSimulations(match.id),
    };
  }

  async broadcastFullState() {
    const snapshot = await this.getSnapshot();
    await this.broker.publish(STATE_CHANNEL, snapshot);
    return snapshot;
  }

  _scheduleNextTick() {
    this._clearTimer();
    if (!this.isPlaying || this.activeSource !== 'simulated') return;
    const intervalMs = Math.round(3000 / this.speed);
    this.timer = setTimeout(() => {
      this._tick().catch((err) => console.error('[Engine] Tick error:', err));
    }, intervalMs);
  }

  _clearTimer() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  async _tick() {
    if (this.activeSource !== 'simulated') return;
    const bundle = await this.ensureMatchEnriched(this.activeMatchId);
    if (!this.isPlaying) return;

    if (this.currentBallIndex >= bundle.balls.length) {
      this.isPlaying = false;
      this._clearTimer();
      await this.broadcastFullState();
      return;
    }

    this.currentBallIndex += 1;
    const ball = bundle.balls[this.currentBallIndex - 1];
    this.db.recordBallEvent(this.activeMatchId, ball);

    const overBalls = bundle.balls
      .slice(0, this.currentBallIndex)
      .filter((b) => b.over === ball.over);

    await this.broker.publish(BALL_CHANNEL, {
      matchId: this.activeMatchId,
      currentBallIndex: this.currentBallIndex,
      totalBalls: bundle.balls.length,
      isPlaying: this.isPlaying,
      speed: this.speed,
      ball,
      overBalls,
    });

    if (this.currentBallIndex >= bundle.balls.length) {
      this.isPlaying = false;
      this._clearTimer();
      await this.broadcastFullState();
      return;
    }

    this._scheduleNextTick();
  }

  async play() {
    if (this.activeSource === 'live-api') {
      return this.refreshActiveLiveMatch();
    }
    const bundle = await this.ensureMatchEnriched(this.activeMatchId);
    if (this.currentBallIndex >= bundle.balls.length) {
      this.currentBallIndex = 0;
    }
    this.isPlaying = true;
    await this.broadcastFullState();
    this._scheduleNextTick();
  }

  async pause() {
    if (this.activeSource === 'live-api') return;
    this.isPlaying = false;
    this._clearTimer();
    await this.broadcastFullState();
  }

  async setSpeed(speed) {
    if (this.activeSource === 'live-api') return;
    const valid = [1, 2, 5];
    if (!valid.includes(Number(speed))) return;
    this.speed = Number(speed);
    if (this.isPlaying) {
      this._scheduleNextTick();
    }
    await this.broadcastFullState();
  }

  async seekToBall(ballIndex) {
    if (this.activeSource === 'live-api') return this.getSnapshot();
    const bundle = await this.ensureMatchEnriched(this.activeMatchId);
    const clamped = Math.max(0, Math.min(bundle.balls.length, Number(ballIndex) || 0));
    this.currentBallIndex = clamped;
    if (this.isPlaying) {
      this._scheduleNextTick();
    }
    return this.broadcastFullState();
  }

  async jumpToNextOver() {
    if (this.activeSource === 'live-api') return this.refreshActiveLiveMatch();
    const bundle = await this.ensureMatchEnriched(this.activeMatchId);
    const nextOverBoundary = Math.min(
      bundle.balls.length,
      (Math.floor(this.currentBallIndex / 6) + 1) * 6
    );
    this.currentBallIndex = nextOverBoundary;
    if (this.isPlaying) {
      this._scheduleNextTick();
    }
    return this.broadcastFullState();
  }

  async switchMatch(matchId, source = 'auto') {
    if (source === 'live-api' || (!MATCHES[matchId] && this.liveApi.apiKey)) {
      return this.selectLiveMatch(matchId);
    }
    if (!MATCHES[matchId]) throw new Error(`Match not found: ${matchId}`);

    this.isPlaying = false;
    this._clearTimer();
    this._clearLivePoll();
    this.activeSource = 'simulated';
    this.activeMatchId = matchId;
    await this.ensureMatchEnriched(matchId);
    this.currentBallIndex = 18;
    return this.broadcastFullState();
  }

  async simulateWhatIf(params) {
    if (this.activeSource === 'live-api') {
      return this._simulateLiveWhatIf(params);
    }

    const bundle = await this.ensureMatchEnriched(this.activeMatchId);
    const { match, balls } = bundle;
    const anchorIndex = Math.max(
      0,
      Math.min(balls.length, params.fromBallIndex ?? this.currentBallIndex)
    );
    const anchorBall = anchorIndex > 0 ? balls[anchorIndex - 1] : null;

    const baseRuns = anchorBall ? anchorBall.runsScored : 0;
    const baseWickets = anchorBall ? anchorBall.wicketsLost : 0;
    const baseBalls = anchorBall ? anchorBall.ballsBowled : 0;
    const target = match.teamB.target;
    const baselineProbA = anchorBall ? anchorBall.ml.win_prob_team_a : 50.0;
    const baselineProbB = anchorBall ? anchorBall.ml.win_prob_team_b : 50.0;

    let deliveries = [];
    let scenarioName = params.scenarioName || 'Custom Simulation';

    if (params.mode === 'ball') {
      const outcome = String(params.outcome ?? '4').toUpperCase();
      const isWicket = outcome === 'W';
      const runs = isWicket ? 0 : Math.max(0, Math.min(6, Number(outcome) || 0));
      deliveries = [{ runs, isWicket }];
      scenarioName = isWicket ? 'Next Ball: WICKET' : `Next Ball: +${runs} Run${runs === 1 ? '' : 's'}`;
    } else {
      const preset = params.overPreset ? OVER_PRESETS[params.overPreset] : null;
      const targetRuns = preset ? preset.runs : Math.max(0, Math.min(36, Number(params.customRuns ?? 12)));
      const targetWickets = preset ? preset.wickets : Math.max(0, Math.min(4, Number(params.customWickets ?? 0)));
      scenarioName = preset
        ? preset.label
        : `Simulated Over (${targetRuns} runs, ${targetWickets} wkt${targetWickets === 1 ? '' : 's'})`;

      const ballsAvailable = Math.min(6, 120 - baseBalls);
      const count = Math.max(1, ballsAvailable);
      deliveries = _distributeOverOutcomes(count, targetRuns, targetWickets);
    }

    const priorWindow = balls.slice(Math.max(0, anchorIndex - 12), anchorIndex);
    const recentRuns = priorWindow.map((b) => b.runs);
    const recentWickets = priorWindow.map((b) => (b.isWicket ? 1 : 0));

    let curRuns = baseRuns;
    let curWickets = baseWickets;
    let curBalls = baseBalls;
    const simStates = [];
    const metaSteps = [];

    for (const deliv of deliveries) {
      if (curBalls >= 120 || curWickets >= 10 || curRuns >= target) break;
      curBalls += 1;
      curRuns += deliv.runs;
      if (deliv.isWicket) curWickets += 1;

      recentRuns.push(deliv.runs);
      recentWickets.push(deliv.isWicket ? 1 : 0);
      if (recentRuns.length > 12) {
        recentRuns.shift();
        recentWickets.shift();
      }

      const crr = Number(((curRuns * 6) / curBalls).toFixed(2));
      const ballsRem = 120 - curBalls;
      const runsNeeded = Math.max(0, target - curRuns);
      const rrr = ballsRem > 0 ? Number(((runsNeeded * 6) / ballsRem).toFixed(2)) : runsNeeded > 0 ? 36 : 0;

      const overIdx = Math.floor((curBalls - 1) / 6);
      const ballInOver = ((curBalls - 1) % 6) + 1;
      const overBall = `${overIdx}.${ballInOver}`;

      simStates.push({
        innings: 2,
        batting_team: 'B',
        runs_scored: curRuns,
        wickets_lost: curWickets,
        balls_bowled: curBalls,
        target,
        runs_last_12_balls: recentRuns.reduce((a, x) => a + x, 0),
        wickets_last_12_balls: recentWickets.reduce((a, x) => a + x, 0),
        crr,
        rrr,
        run_rate_diff: Number((crr - rrr).toFixed(2)),
        last_ball_runs: deliv.runs,
        last_ball_wicket: deliv.isWicket,
        prev_win_prob_team_a: null,
      });

      metaSteps.push({
        ballIndex: curBalls,
        overBall,
        runs: deliv.runs,
        isWicket: deliv.isWicket,
        runsScored: curRuns,
        wicketsLost: curWickets,
      });
    }

    const preds = simStates.length > 0 ? await predictBatch(simStates) : [];
    const ghostPoints = metaSteps.map((m, idx) => ({
      ...m,
      winProbA: preds[idx].win_prob_team_a,
      winProbB: preds[idx].win_prob_team_b,
      momentumScore: preds[idx].momentum_score,
      pressureIndex: preds[idx].pressure_index,
      featureImpact: preds[idx].feature_impact,
    }));

    const finalGhost = ghostPoints[ghostPoints.length - 1] || {
      winProbA: baselineProbA,
      winProbB: baselineProbB,
      ballIndex: anchorIndex,
      overBall: anchorBall?.overBall || '0.0',
    };

    const futureActualBall = balls[Math.min(balls.length - 1, finalGhost.ballIndex - 1)];
    const actualFutureProbA = futureActualBall ? futureActualBall.ml.win_prob_team_a : baselineProbA;
    const actualFutureProbB = futureActualBall ? futureActualBall.ml.win_prob_team_b : baselineProbB;

    const result = {
      matchId: match.id,
      fromBallIndex: anchorIndex,
      fromOverBall: anchorBall ? anchorBall.overBall : '0.0',
      scenarioName,
      baselineProbA,
      baselineProbB,
      actualFutureProbA,
      actualFutureProbB,
      simulatedProbA: finalGhost.winProbA,
      simulatedProbB: finalGhost.winProbB,
      deltaFromCurrentA: Number((finalGhost.winProbA - baselineProbA).toFixed(1)),
      deltaFromCurrentB: Number((finalGhost.winProbB - baselineProbB).toFixed(1)),
      deltaVsActualA: Number((finalGhost.winProbA - actualFutureProbA).toFixed(1)),
      ghostPoints,
      savedRecord: null,
    };

    if (params.save) {
      result.savedRecord = this.db.saveSimulation({
        matchId: match.id,
        fromBallIndex: anchorIndex,
        fromOverBall: result.fromOverBall,
        scenarioName,
        actualProbA: baselineProbA,
        simulatedProbA: finalGhost.winProbA,
        deltaA: result.deltaFromCurrentA,
        payload: { ghostPoints: result.ghostPoints, scenarioName },
      });
    }

    return result;
  }

  async _simulateLiveWhatIf(params) {
    const snapshot = await this.getSnapshot();
    const latest = snapshot.latestBall;
    const baseRuns = latest?.runsScored ?? 0;
    const baseWickets = latest?.wicketsLost ?? 0;
    const baseBalls = latest?.ballsBowled ?? 1;
    const target = snapshot.teamB.target || 0;
    const baselineProbA = latest?.ml.win_prob_team_a ?? 50;
    const baselineProbB = latest?.ml.win_prob_team_b ?? 50;
    const battingTeam = latest?.battingTeam || 'B';
    const maxBalls = (snapshot.maxOvers || 20) * 6;

    let deliveries = [];
    let scenarioName = params.scenarioName || 'Live What-If';
    if (params.mode === 'ball') {
      const outcome = String(params.outcome ?? '4').toUpperCase();
      const isWicket = outcome === 'W';
      const runs = isWicket ? 0 : Math.max(0, Math.min(6, Number(outcome) || 0));
      deliveries = [{ runs, isWicket }];
      scenarioName = isWicket ? 'Next Ball: WICKET' : `Next Ball: +${runs} Run${runs === 1 ? '' : 's'}`;
    } else {
      const preset = params.overPreset ? OVER_PRESETS[params.overPreset] : null;
      const targetRuns = preset ? preset.runs : Math.max(0, Math.min(36, Number(params.customRuns ?? 12)));
      const targetWickets = preset ? preset.wickets : Math.max(0, Math.min(4, Number(params.customWickets ?? 0)));
      scenarioName = preset
        ? preset.label
        : `Simulated Over (${targetRuns} runs, ${targetWickets} wkts)`;
      deliveries = _distributeOverOutcomes(6, targetRuns, targetWickets);
    }

    const scale = maxBalls > 120 ? 120 / maxBalls : 1;
    let curRuns = baseRuns;
    let curWickets = baseWickets;
    let curBalls = baseBalls;
    const simStates = [];
    const metaSteps = [];

    for (let i = 0; i < deliveries.length; i++) {
      const d = deliveries[i];
      if (curWickets >= 10) break;
      curBalls += 1;
      curRuns += d.runs;
      if (d.isWicket) curWickets += 1;

      const crr = Number(((curRuns * 6) / Math.max(1, curBalls)).toFixed(2));
      const rrr =
        target > 0 && maxBalls > curBalls
          ? Number((((target - curRuns) * 6) / (maxBalls - curBalls)).toFixed(2))
          : 8.25;

      simStates.push({
        innings: target > 0 ? 2 : 1,
        batting_team: battingTeam,
        runs_scored: Math.round(curRuns * scale),
        wickets_lost: curWickets,
        balls_bowled: Math.max(1, Math.min(120, Math.round(curBalls * scale))),
        target: target > 0 ? Math.round(target * scale) : 0,
        runs_last_12_balls: Math.round(crr * 2),
        wickets_last_12_balls: d.isWicket ? 1 : 0,
        crr,
        rrr,
        run_rate_diff: Number((crr - rrr).toFixed(2)),
        last_ball_runs: d.runs,
        last_ball_wicket: d.isWicket,
      });

      metaSteps.push({
        ballIndex: snapshot.currentBallIndex + i + 1,
        overBall: `${Math.floor(curBalls / 6)}.${curBalls % 6 || 6}`,
        runs: d.runs,
        isWicket: d.isWicket,
        runsScored: curRuns,
        wicketsLost: curWickets,
      });
    }

    const preds = simStates.length > 0 ? await predictBatch(simStates) : [];
    const ghostPoints = metaSteps.map((m, idx) => ({
      ...m,
      winProbA: preds[idx].win_prob_team_a,
      winProbB: preds[idx].win_prob_team_b,
      momentumScore: preds[idx].momentum_score,
      pressureIndex: preds[idx].pressure_index,
      featureImpact: preds[idx].feature_impact,
    }));

    const finalGhost = ghostPoints[ghostPoints.length - 1] || {
      winProbA: baselineProbA,
      winProbB: baselineProbB,
    };

    const result = {
      matchId: snapshot.matchId,
      fromBallIndex: snapshot.currentBallIndex,
      fromOverBall: latest?.overBall || '0.0',
      scenarioName,
      baselineProbA,
      baselineProbB,
      actualFutureProbA: baselineProbA,
      actualFutureProbB: baselineProbB,
      simulatedProbA: finalGhost.winProbA,
      simulatedProbB: finalGhost.winProbB,
      deltaFromCurrentA: Number((finalGhost.winProbA - baselineProbA).toFixed(1)),
      deltaFromCurrentB: Number((finalGhost.winProbB - baselineProbB).toFixed(1)),
      deltaVsActualA: Number((finalGhost.winProbA - baselineProbA).toFixed(1)),
      ghostPoints,
      savedRecord: null,
    };

    if (params.save) {
      result.savedRecord = this.db.saveSimulation({
        matchId: snapshot.matchId,
        fromBallIndex: snapshot.currentBallIndex,
        fromOverBall: result.fromOverBall,
        scenarioName,
        actualProbA: baselineProbA,
        simulatedProbA: finalGhost.winProbA,
        deltaA: result.deltaFromCurrentA,
        payload: { ghostPoints: result.ghostPoints, scenarioName },
      });
    }
    return result;
  }
}

function _distributeOverOutcomes(count, totalRuns, totalWickets) {
  const outcomes = Array.from({ length: count }, () => ({ runs: 0, isWicket: false }));
  let wktsRemaining = Math.min(totalWickets, count);
  for (let i = 0; i < count && wktsRemaining > 0; i++) {
    if (i % 2 === 1 || count - i <= wktsRemaining) {
      outcomes[i].isWicket = true;
      wktsRemaining -= 1;
    }
  }

  let runsLeft = totalRuns;
  const nonWicketIndices = outcomes
    .map((o, idx) => (!o.isWicket ? idx : -1))
    .filter((idx) => idx !== -1);

  if (nonWicketIndices.length === 0) return outcomes;

  let safety = 0;
  while (runsLeft > 0 && safety < 50) {
    safety += 1;
    let progressed = false;
    for (const idx of nonWicketIndices) {
      if (runsLeft <= 0) break;
      const room = 6 - outcomes[idx].runs;
      if (room <= 0) continue;
      let add = 0;
      if (runsLeft >= 6 && room >= 6) add = 6;
      else if (runsLeft >= 4 && room >= 4) add = 4;
      else if (runsLeft >= 2 && room >= 2) add = 2;
      else add = 1;
      outcomes[idx].runs += add;
      runsLeft -= add;
      progressed = true;
    }
    if (!progressed) break;
  }

  return outcomes;
}

module.exports = { MatchEngine, OVER_PRESETS };
