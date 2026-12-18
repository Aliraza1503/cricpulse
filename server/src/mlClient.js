const RAW_ML_URL = (process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000').trim().replace(/\/+$/, '');
const ML_SERVICE_URL = /^https?:\/\//i.test(RAW_ML_URL) ? RAW_ML_URL : `http://${RAW_ML_URL}`;

/**
 * Fallback deterministic logistic win-probability estimator when ML service
 * is unavailable or still booting.
 */
function fallbackPredict(state) {
  const {
    innings = 2,
    batting_team = 'B',
    runs_scored = 0,
    wickets_lost = 0,
    balls_bowled = 1,
    target = 0,
    runs_last_12_balls = 0,
    wickets_last_12_balls = 0,
    crr = 0,
    rrr = 8.25,
    last_ball_runs = null,
    last_ball_wicket = false,
  } = state;

  let battingProb = 50;
  if (innings === 2 && target > 0) {
    if (runs_scored >= target) {
      battingProb = 100;
    } else if (balls_bowled >= 120 || wickets_lost >= 10) {
      battingProb = runs_scored === target - 1 ? 50 : 0;
    } else {
      const logit =
        0.22 * (crr - rrr) -
        0.38 * wickets_lost +
        0.04 * (runs_last_12_balls - 14) -
        0.45 * wickets_last_12_balls +
        0.012 * (120 - balls_bowled) * (crr >= rrr ? 0.4 : -0.35);
      battingProb = 100 / (1 + Math.exp(-logit));
    }
  } else {
    const logit = 0.28 * (crr - 8.25) - 0.32 * wickets_lost;
    battingProb = 100 / (1 + Math.exp(-logit));
  }

  battingProb = Number(Math.max(0.5, Math.min(99.5, battingProb)).toFixed(1));
  if (innings === 2 && target > 0 && runs_scored >= target) battingProb = 100;
  if (innings === 2 && target > 0 && (balls_bowled >= 120 || wickets_lost >= 10) && runs_scored < target - 1) {
    battingProb = 0;
  }

  const win_prob_team_a = batting_team === 'A' ? battingProb : Number((100 - battingProb).toFixed(1));
  const win_prob_team_b = Number((100 - win_prob_team_a).toFixed(1));

  const windowBalls = Math.min(12, Math.max(1, balls_bowled));
  const recentRr = (runs_last_12_balls * 6) / windowBalls;
  const bench = innings === 2 && target > 0 ? Math.min(rrr, 16) : 8.25;
  let batMom = (recentRr - bench) * 9.5 - wickets_last_12_balls * 24;
  if (last_ball_runs === 6) batMom += 12;
  else if (last_ball_runs === 4) batMom += 7;
  else if (last_ball_wicket) batMom -= 18;
  batMom = Math.max(-100, Math.min(100, batMom));
  const momentum_score = Number((batting_team === 'A' ? batMom : -batMom).toFixed(1));

  const pressureRaw =
    innings === 2 && target > 0
      ? Math.min(10, Math.max(0, 1.5 + Math.max(0, rrr - 6.5) * 0.65 + wickets_lost * 0.68))
      : 3.5;
  const score = Number(pressureRaw.toFixed(1));
  const label = score < 3 ? 'Low' : score < 6 ? 'Medium' : score < 8.3 ? 'High' : 'Extreme';

  const impacts = [];
  const sign = batting_team === 'A' ? 1 : -1;
  if (last_ball_wicket) impacts.push(`${(-9.5 * sign).toFixed(1)}% due to Wicket`);
  else if (last_ball_runs === 6) impacts.push(`${(5.2 * sign >= 0 ? '+' : '')}${(5.2 * sign).toFixed(1)}% due to Six hit`);
  else if (last_ball_runs === 4) impacts.push(`${(3.1 * sign >= 0 ? '+' : '')}${(3.1 * sign).toFixed(1)}% due to Boundary (4)`);
  impacts.push(`${((crr - rrr) * 0.4 * sign >= 0 ? '+' : '')}${((crr - rrr) * 0.4 * sign).toFixed(1)}% due to ${crr >= rrr ? 'RRR dropping' : 'RRR climbing'}`);
  impacts.push(`${((recentRr - 8) * 0.4 * sign >= 0 ? '+' : '')}${((recentRr - 8) * 0.4 * sign).toFixed(1)}% due to ${recentRr >= 8 ? '2-over surge' : '2-over squeeze'}`);

  return {
    win_prob_team_a,
    win_prob_team_b,
    momentum_score,
    pressure_index: { score, label },
    feature_impact: impacts.slice(0, 3),
    feature_impact_details: [],
    model_used: 'Node Fallback Heuristic',
  };
}

async function predictSingle(state) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    const res = await fetch(`${ML_SERVICE_URL}/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`ML HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    return fallbackPredict(state);
  }
}

async function predictBatch(states) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(`${ML_SERVICE_URL}/predict-batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ states }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`ML HTTP ${res.status}`);
    const data = await res.json();
    return data.predictions;
  } catch (err) {
    return states.map(fallbackPredict);
  }
}

async function checkMlHealth() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(`${ML_SERVICE_URL}/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { ok: false };
    return { ok: true, ...(await res.json()) };
  } catch {
    return { ok: false };
  }
}

module.exports = { predictSingle, predictBatch, checkMlHealth, ML_SERVICE_URL };
