/**
 * Two complete, deterministic 20-over T20 match scripts with realistic
 * ball-by-ball commentary, batter milestones, bowler spells, and 1st-innings worm data.
 */

function expandOverSequence(oversSpec, meta) {
  const {
    teamA,
    teamB,
    target,
    batters,
    bowlers,
    dismissalNotes,
  } = meta;

  const balls = [];
  let runsScored = 0;
  let wicketsLost = 0;
  let strikerIdx = 0;
  let nonStrikerIdx = 1;
  let nextBatterIdx = 2;

  const batterStats = batters.map((name) => ({
    name,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    milestone50: false,
    milestone100: false,
  }));

  const recentRuns = [];
  const recentWickets = [];
  let ballIndex = 0;

  for (let over = 0; over < oversSpec.length; over++) {
    const overBalls = oversSpec[over].outcomes;
    const bowler = bowlers[over % bowlers.length];
    let overRuns = 0;

    for (let b = 0; b < overBalls.length; b++) {
      ballIndex += 1;
      const raw = overBalls[b];
      const isWicket = raw === 'W';
      const ballRuns = isWicket ? 0 : Number(raw);
      const ballInOver = b + 1;

      const striker = batterStats[strikerIdx];
      striker.balls += 1;
      if (!isWicket) {
        striker.runs += ballRuns;
        if (ballRuns === 4) striker.fours += 1;
        if (ballRuns === 6) striker.sixes += 1;
      }

      runsScored += ballRuns;
      overRuns += ballRuns;
      if (isWicket) wicketsLost += 1;

      recentRuns.push(ballRuns);
      recentWickets.push(isWicket ? 1 : 0);
      if (recentRuns.length > 12) {
        recentRuns.shift();
        recentWickets.shift();
      }

      let milestone = null;
      if (!isWicket && striker.runs >= 100 && !striker.milestone100) {
        striker.milestone100 = true;
        milestone = 'CENTURY';
      } else if (!isWicket && striker.runs >= 50 && !striker.milestone50) {
        striker.milestone50 = true;
        milestone = 'FIFTY';
      }

      const crr = Number(((runsScored * 6) / ballIndex).toFixed(2));
      const ballsRem = 120 - ballIndex;
      const runsNeeded = Math.max(0, target - runsScored);
      const rrr =
        ballsRem > 0
          ? Number(((runsNeeded * 6) / ballsRem).toFixed(2))
          : runsNeeded > 0
          ? 36.0
          : 0.0;

      const overBall = `${over}.${ballInOver}`;
      const oversDisplay = ballInOver === 6 ? `${over + 1}.0` : `${over}.${ballInOver}`;

      let eventType = 'DOT';
      if (isWicket) eventType = 'WICKET';
      else if (ballRuns === 6) eventType = 'SIX';
      else if (ballRuns === 4) eventType = 'FOUR';
      else if (ballRuns === 3) eventType = 'THREE';
      else if (ballRuns === 2) eventType = 'DOUBLE';
      else if (ballRuns === 1) eventType = 'SINGLE';

      const customNote = oversSpec[over].notes?.[b];
      const commentary = buildCommentary({
        customNote,
        bowler,
        batter: striker.name,
        ballRuns,
        isWicket,
        milestone,
        batterRuns: striker.runs,
        batterBalls: striker.balls,
        dismissal: dismissalNotes?.[wicketsLost - 1],
        over,
        runsNeeded,
        ballsRem,
      });

      balls.push({
        ballIndex,
        over,
        ballInOver,
        overBall,
        oversDisplay,
        innings: 2,
        battingTeam: 'B',
        runs: ballRuns,
        isWicket,
        eventType,
        milestone,
        runsScored,
        wicketsLost,
        ballsBowled: ballIndex,
        target,
        runsNeeded,
        ballsRemaining: ballsRem,
        runsLast12Balls: recentRuns.reduce((a, x) => a + x, 0),
        wicketsLast12Balls: recentWickets.reduce((a, x) => a + x, 0),
        crr,
        rrr,
        runRateDiff: Number((crr - rrr).toFixed(2)),
        batter: striker.name,
        batterRuns: striker.runs,
        batterBalls: striker.balls,
        nonStriker: batterStats[nonStrikerIdx]?.name || 'Partner',
        bowler,
        commentary,
        overRunsSoFar: overRuns,
      });

      if (isWicket) {
        if (nextBatterIdx < batterStats.length) {
          strikerIdx = nextBatterIdx;
          nextBatterIdx += 1;
        }
      } else if (ballRuns % 2 === 1) {
        [strikerIdx, nonStrikerIdx] = [nonStrikerIdx, strikerIdx];
      }

      if (runsScored >= target || wicketsLost >= 10) {
        return balls;
      }
    }

    // Rotate strike at end of over
    [strikerIdx, nonStrikerIdx] = [nonStrikerIdx, strikerIdx];
  }

  return balls;
}

function buildCommentary({
  customNote,
  bowler,
  batter,
  ballRuns,
  isWicket,
  milestone,
  batterRuns,
  batterBalls,
  dismissal,
  over,
  runsNeeded,
  ballsRem,
}) {
  if (customNote) {
    return `${bowler} to ${batter}, ${customNote}`;
  }
  if (isWicket) {
    const how = dismissal || 'caught at deep mid-wicket!';
    return `${bowler} to ${batter}, OUT! ${how} Huge breakthrough in over ${over + 1}!`;
  }
  if (milestone === 'FIFTY') {
    return `${bowler} to ${batter}, ${ballRuns} runs! Raises his bat for a blistering FIFTY (${batterRuns} off ${batterBalls})!`;
  }
  if (milestone === 'CENTURY') {
    return `${bowler} to ${batter}, ${ballRuns} runs! SENSATIONAL CENTURY (${batterRuns} off ${batterBalls})!`;
  }
  if (ballRuns === 6) {
    return `${bowler} to ${batter}, SIX! Clean swing over long-on, sails 92 meters into the second tier!`;
  }
  if (ballRuns === 4) {
    return `${bowler} to ${batter}, FOUR! Pierces the gap through extra cover with surgical timing.`;
  }
  if (ballRuns === 2) {
    return `${bowler} to ${batter}, 2 runs. Driven into the deep, rapid running between the wickets.`;
  }
  if (ballRuns === 1) {
    const tail = runsNeeded <= 24 && ballsRem <= 18 ? ` (${runsNeeded} needed off ${ballsRem} balls)` : '';
    return `${bowler} to ${batter}, 1 run. Tucked away into the leg side to rotate strike${tail}.`;
  }
  return `${bowler} to ${batter}, no run. Good length, tight channel outside off — builds dot-ball pressure.`;
}

function buildTeamAWorm(runsPerOver) {
  let cumulative = 0;
  let wicketsCum = 0;
  return runsPerOver.map((item, idx) => {
    cumulative += item.r;
    wicketsCum += item.w || 0;
    return {
      over: idx + 1,
      runsInOver: item.r,
      wicketsInOver: item.w || 0,
      cumulativeRuns: cumulative,
      cumulativeWickets: wicketsCum,
    };
  });
}

// ============================================================================
// MATCH 1: Royal Titans vs Coastal Strikers — Last-Over Nail-Biter Chase
// Team A: 193/5 (20.0) -> Target 194
// Team B: 195/6 (20.0) -> Wins off the final delivery!
// ============================================================================
const match1FirstInnings = buildTeamAWorm([
  { r: 8, w: 0 },
  { r: 12, w: 0 },
  { r: 14, w: 1 },
  { r: 9, w: 0 },
  { r: 11, w: 0 },
  { r: 7, w: 1 }, // PP: 61/2
  { r: 8, w: 0 },
  { r: 6, w: 0 },
  { r: 10, w: 1 },
  { r: 7, w: 0 },
  { r: 9, w: 0 },
  { r: 8, w: 0 },
  { r: 11, w: 1 },
  { r: 8, w: 0 },
  { r: 9, w: 0 },
  { r: 13, w: 0 },
  { r: 10, w: 1 },
  { r: 12, w: 0 },
  { r: 10, w: 0 },
  { r: 11, w: 0 }, // Total: 193/5
]);

const match1Overs = [
  { outcomes: [0, 4, 1, 0, 2, 4] }, // 1: 11/0
  { outcomes: [1, 6, 0, 1, 4, 0] }, // 2: 23/0
  { outcomes: [4, 1, 'W', 0, 2, 1], notes: { 2: 'OUT! Clean bowled by an inswinging yorker!' } }, // 3: 31/1
  { outcomes: [0, 4, 4, 1, 0, 2] }, // 4: 42/1
  { outcomes: [1, 6, 0, 2, 1, 4] }, // 5: 56/1
  { outcomes: [0, 1, 1, 0, 4, 1] }, // 6: 63/1 (Strong PP!)
  { outcomes: [1, 0, 1, 2, 0, 1] }, // 7: 68/1
  { outcomes: [0, 'W', 0, 1, 1, 0], notes: { 1: 'OUT! Top-edged sweep straight to short fine leg!' } }, // 8: 70/2
  { outcomes: [1, 0, 4, 1, 0, 1] }, // 9: 77/2
  { outcomes: [0, 1, 0, 'W', 0, 2], notes: { 3: 'OUT! Trapped plumb in front on the back foot!' } }, // 10: 80/3
  { outcomes: [1, 2, 0, 1, 4, 0] }, // 11: 88/3
  { outcomes: [1, 0, 1, 0, 2, 1] }, // 12: 93/3
  { outcomes: [4, 1, 0, 1, 6, 1] }, // 13: 106/3
  { outcomes: [1, 4, 2, 0, 4, 1] }, // 14: 118/3
  { outcomes: [6, 1, 'W', 0, 1, 2], notes: { 2: 'OUT! Sliced high to deep point after a blitz!' } }, // 15: 128/4
  { outcomes: [4, 2, 1, 6, 0, 1] }, // 16: 142/4
  { outcomes: [1, 4, 0, 2, 6, 1] }, // 17: 156/4
  { outcomes: [0, 1, 4, 1, 'W', 1], notes: { 4: 'OUT! Slower bouncer deceives the batter!' } }, // 18: 163/5
  { outcomes: [2, 6, 0, 1, 4, 2] }, // 19: 178/5 (Need 16 off 6!)
  {
    outcomes: [6, 4, 'W', 2, 1, 4],
    notes: {
      0: 'SIX! High over cow corner — 10 needed from 5 balls!',
      1: 'FOUR! Slashed past backward point — 6 needed from 4!',
      2: 'OUT! Caught at long-off! Absolute silence in the stands — 6 off 3!',
      3: '2 runs! Desperate dive at the striker end, 4 needed off 2!',
      4: '1 run! Yorker dug out to mid-off — 3 NEEDED OFF THE FINAL BALL!',
      5: 'FOUR!! LAUNCHED OVER EXTRA COVER! COASTAL STRIKERS WIN A CLASSIC!',
    },
  }, // 20: 195/6!
];

const match1 = {
  id: 'titans-strikers-thriller',
  title: 'Royal Titans vs Coastal Strikers',
  subtitle: 'IPL-Style Qualifier • Last-Over Nail-Biter',
  venue: 'Wankhede Broadcast Arena, Mumbai',
  teamA: {
    name: 'Royal Titans',
    short: 'RYT',
    color: '#06b6d4',
    score: 193,
    wickets: 5,
    overs: '20.0',
    worm: match1FirstInnings,
  },
  teamB: {
    name: 'Coastal Strikers',
    short: 'CST',
    color: '#f59e0b',
    target: 194,
  },
  balls: expandOverSequence(match1Overs, {
    teamA: 'Royal Titans',
    teamB: 'Coastal Strikers',
    target: 194,
    batters: [
      'A. Sharma',
      'R. Gaikwad',
      'S. Yadav',
      'H. Pandya',
      'R. Singh',
      'M. Stoinis',
      'K. Jadeja',
      'D. Chahar',
    ],
    bowlers: ['J. Bumrah', 'T. Boult', 'R. Khan', 'M. Pathirana', 'K. Yadav'],
    dismissalNotes: [
      'Castled by a blistering yorker!',
      'Top-edge taken cleanly at short fine leg!',
      'LBW! Dead in front to the sharp slider!',
      'Caught at deep cover right after clearing the ropes!',
      'Deceived by a back-of-the-hand slower ball!',
      'Caught in the deep going for glory!',
    ],
  }),
};

// ============================================================================
// MATCH 2: Northern Knights vs Emerald Royals — Middle-Order Collapse
// Team A: 177/7 (20.0) -> Target 178
// Team B: Cruises to 87/1 (8.0), collapses to 113/6, loses by 4 runs (173/8)
// ============================================================================
const match2FirstInnings = buildTeamAWorm([
  { r: 7, w: 0 },
  { r: 10, w: 0 },
  { r: 6, w: 1 },
  { r: 11, w: 0 },
  { r: 9, w: 0 },
  { r: 8, w: 1 }, // PP: 51/2
  { r: 7, w: 0 },
  { r: 9, w: 0 },
  { r: 12, w: 0 },
  { r: 8, w: 1 },
  { r: 7, w: 0 },
  { r: 10, w: 1 },
  { r: 8, w: 0 },
  { r: 6, w: 1 },
  { r: 11, w: 0 },
  { r: 9, w: 0 },
  { r: 12, w: 1 },
  { r: 8, w: 0 },
  { r: 11, w: 1 },
  { r: 12, w: 0 }, // Total: 177/7
]);

const match2Overs = [
  { outcomes: [4, 1, 0, 4, 2, 1] }, // 1: 12/0
  { outcomes: [1, 4, 6, 0, 1, 0] }, // 2: 24/0
  { outcomes: [0, 4, 1, 2, 4, 1] }, // 3: 36/0
  { outcomes: [6, 0, 1, 'W', 0, 4], notes: { 3: 'OUT! Edged behind to the keeper!' } }, // 4: 47/1
  { outcomes: [1, 4, 0, 6, 1, 2] }, // 5: 61/1
  { outcomes: [4, 1, 2, 0, 4, 1] }, // 6: 73/1
  { outcomes: [1, 2, 1, 0, 4, 0] }, // 7: 81/1
  { outcomes: [1, 0, 2, 1, 1, 1] }, // 8: 87/1 (Cruising!)
  { outcomes: [0, 'W', 0, 1, 'W', 0], notes: { 1: 'OUT! Mistimed loft to long-on!', 4: 'OUT! Golden duck — bowled through the gate!' } }, // 9: 88/3
  { outcomes: [0, 1, 0, 'W', 0, 0], notes: { 3: 'OUT! Sharp catch at slip! Three wickets in 10 balls!' } }, // 10: 89/4
  { outcomes: [1, 0, 2, 0, 'W', 1], notes: { 4: 'OUT! Run out by a direct hit from backward point!' } }, // 11: 93/5
  { outcomes: [0, 4, 1, 0, 1, 0] }, // 12: 99/5
  { outcomes: [0, 1, 'W', 0, 2, 1], notes: { 2: 'OUT! Caught & bowled! The collapse continues!' } }, // 13: 103/6
  { outcomes: [4, 1, 6, 0, 1, 2] }, // 14: 117/6
  { outcomes: [1, 0, 4, 2, 1, 4] }, // 15: 129/6
  { outcomes: [6, 1, 0, 1, 'W', 0], notes: { 4: 'OUT! Caught on the boundary rope after a valiant counter!' } }, // 16: 137/7
  { outcomes: [1, 4, 0, 2, 1, 1] }, // 17: 146/7
  { outcomes: [0, 2, 4, 1, 0, 1] }, // 18: 154/7
  { outcomes: [1, 0, 4, 1, 1, 0] }, // 19: 161/7 (Need 17 off 6)
  {
    outcomes: [4, 1, 'W', 6, 0, 1],
    notes: {
      0: 'FOUR! Slapped through point — 13 off 5!',
      1: '1 run! High full toss only yields a single — 12 off 4!',
      2: 'OUT! Cleaned up by a pinpoint yorker — 12 needed off 3!',
      3: 'SIX! Massive blow over square leg — 6 needed off 2!',
      4: 'DOT BALL! Swing and a miss — 6 needed off the final ball!',
      5: '1 run only! Driven to long-on — NORTHERN KNIGHTS WIN BY 4 RUNS!',
    },
  }, // 20: 173/8
];

const match2 = {
  id: 'knights-royals-collapse',
  title: 'Northern Knights vs Emerald Royals',
  subtitle: 'League Eliminator • Dramatic Middle-Order Collapse',
  venue: 'Eden Floodlight Stadium, Kolkata',
  teamA: {
    name: 'Northern Knights',
    short: 'NKN',
    color: '#06b6d4',
    score: 177,
    wickets: 7,
    overs: '20.0',
    worm: match2FirstInnings,
  },
  teamB: {
    name: 'Emerald Royals',
    short: 'EMR',
    color: '#f59e0b',
    target: 178,
  },
  balls: expandOverSequence(match2Overs, {
    teamA: 'Northern Knights',
    teamB: 'Emerald Royals',
    target: 178,
    batters: [
      'J. Buttler',
      'Y. Jaiswal',
      'S. Samson',
      'R. Parag',
      'S. Hetmyer',
      'D. Jurel',
      'R. Ashwin',
      'T. Curran',
      'A. Khan',
      'Y. Chahal',
    ],
    bowlers: ['M. Starc', 'S. Narine', 'V. Chakravarthy', 'A. Russell', 'H. Rana'],
    dismissalNotes: [
      'Thin outside edge snapped up by the keeper!',
      'Lofted straight down long-on’s throat!',
      'Castled through the gate on a wicked googly!',
      'Razor-sharp grab at first slip!',
      'Direct hit at the non-striker end! Chaos!',
      'Leading edge pops right back to the bowler!',
      'Caught inches inside the boundary cushion!',
      'Shattered the base of leg stump!',
    ],
  }),
};

const MATCHES = {
  [match1.id]: match1,
  [match2.id]: match2,
};

module.exports = { MATCHES };
