import React, { useMemo } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { MatchSnapshot, SimulationResult } from '../types/match';

interface WinProbChartProps {
  snapshot: MatchSnapshot;
  simulation: SimulationResult | null;
}

interface ChartPoint {
  ballIndex: number;
  overBall: string;
  probA: number;
  probB: number;
  ghostProbA?: number;
  ghostProbB?: number;
  isWicket?: boolean;
  isLatest?: boolean;
  scoreText?: string;
  commentary?: string;
  deltaA?: number;
  isGhostOnly?: boolean;
}

const CurveDot: React.FC<{
  cx?: number;
  cy?: number;
  payload?: ChartPoint;
}> = ({ cx, cy, payload }) => {
  if (!cx || !cy) return null;
  if (payload?.isWicket) {
    return (
      <circle
        cx={cx}
        cy={cy}
        r={3.8}
        fill="#ef4444"
        stroke="#0a0c10"
        strokeWidth={1.5}
      />
    );
  }
  if (payload?.isLatest) {
    return (
      <circle
        cx={cx}
        cy={cy}
        r={4}
        fill="#fb923c"
        stroke="#ffffff"
        strokeWidth={1.5}
      />
    );
  }
  return null;
};

export const WinProbChart: React.FC<WinProbChartProps> = ({ snapshot, simulation }) => {
  const { timeline, teamA, teamB } = snapshot;

  const data = useMemo(() => {
    const map = new Map<number, ChartPoint>();

    map.set(0, {
      ballIndex: 0,
      overBall: '0.0',
      probA: 50,
      probB: 50,
      scoreText: '0/0',
      commentary: 'Start of 2nd innings chase',
      deltaA: 0,
    });

    const lastIdx = timeline[timeline.length - 1]?.ballIndex;

    for (const b of timeline) {
      map.set(b.ballIndex, {
        ballIndex: b.ballIndex,
        overBall: b.overBall,
        probA: b.ml.win_prob_team_a,
        probB: b.ml.win_prob_team_b,
        isWicket: b.isWicket,
        isLatest: b.ballIndex === lastIdx,
        scoreText: `${b.runsScored}/${b.wicketsLost}`,
        commentary: b.commentary,
        deltaA: b.probDeltaA,
      });
    }

    if (simulation && simulation.ghostPoints.length > 0) {
      const anchor = map.get(simulation.fromBallIndex);
      if (anchor) {
        anchor.ghostProbA = anchor.probA;
        anchor.ghostProbB = anchor.probB;
      }

      for (const gp of simulation.ghostPoints) {
        const existing = map.get(gp.ballIndex);
        if (existing) {
          existing.ghostProbA = gp.winProbA;
          existing.ghostProbB = gp.winProbB;
        } else {
          map.set(gp.ballIndex, {
            ballIndex: gp.ballIndex,
            overBall: gp.overBall,
            probA: undefined as unknown as number,
            probB: undefined as unknown as number,
            ghostProbA: gp.winProbA,
            ghostProbB: gp.winProbB,
            scoreText: `${gp.runsScored}/${gp.wicketsLost} (Sim)`,
            commentary: `What-If projection: ${gp.isWicket ? 'Wicket' : `+${gp.runs} runs`}`,
            isGhostOnly: true,
          });
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => a.ballIndex - b.ballIndex);
  }, [timeline, simulation]);

  return (
    <div className="rounded-lg border border-white/[0.08] bg-[#11141c] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
            Win Probability Curve
          </h2>
          {simulation && (
            <span className="rounded border border-violet-400/40 bg-violet-500/10 px-2 py-0.5 text-[10px] font-semibold text-violet-300">
              Ghost Active
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-sky-400" />
            {teamA.short}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-orange-400" />
            {teamB.short}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-rose-500" />
            Wicket
          </span>
          {simulation && (
            <span className="inline-flex items-center gap-1.5 text-violet-300">
              <span className="inline-block h-0.5 w-3.5 border-t-2 border-dashed border-violet-400" />
              What-If
            </span>
          )}
        </div>
      </div>

      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 2 }}>
            <defs>
              <linearGradient id="probBGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#fb923c" stopOpacity={0.22} />
                <stop offset="95%" stopColor="#fb923c" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="probAGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.16} />
                <stop offset="95%" stopColor="#38bdf8" stopOpacity={0} />
              </linearGradient>
            </defs>

            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
            <XAxis
              dataKey="overBall"
              stroke="#3f3f46"
              tick={{ fill: '#71717a', fontSize: 11 }}
              minTickGap={24}
            />
            <YAxis
              domain={[0, 100]}
              stroke="#3f3f46"
              tick={{ fill: '#71717a', fontSize: 11 }}
              tickFormatter={(v) => `${v}%`}
            />
            <ReferenceLine y={50} stroke="rgba(255,255,255,0.14)" strokeDasharray="4 4" />

            <Tooltip
              cursor={{ stroke: 'rgba(255, 255, 255, 0.2)', strokeWidth: 1 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const pt = payload[0].payload as ChartPoint;
                return (
                  <div className="max-w-xs rounded-md border border-white/10 bg-[#0d1017] p-2.5 text-xs shadow-xl">
                    <div className="mb-1 flex items-center justify-between gap-3">
                      <span className="font-mono font-semibold text-white">
                        Ov {pt.overBall} • {pt.scoreText}
                      </span>
                      {typeof pt.deltaA === 'number' && pt.ballIndex > 0 && (
                        <span
                          className={`font-mono text-[11px] font-semibold ${
                            -pt.deltaA >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {teamB.short} {-pt.deltaA >= 0 ? '+' : ''}
                          {(-pt.deltaA).toFixed(1)}%
                        </span>
                      )}
                    </div>
                    {typeof pt.probA === 'number' && (
                      <div className="mb-1 flex gap-3 font-mono text-[11px] tabular-nums">
                        <span className="text-sky-400">
                          {teamA.short} {pt.probA.toFixed(1)}%
                        </span>
                        <span className="text-orange-400">
                          {teamB.short} {pt.probB.toFixed(1)}%
                        </span>
                      </div>
                    )}
                    {typeof pt.ghostProbB === 'number' && (
                      <div className="mb-1 font-mono text-[11px] tabular-nums text-violet-300">
                        What-If {teamB.short} {pt.ghostProbB.toFixed(1)}%
                      </div>
                    )}
                    <p className="leading-snug text-zinc-400">{pt.commentary}</p>
                  </div>
                );
              }}
            />

            <Area
              type="monotone"
              dataKey="probA"
              stroke="#38bdf8"
              strokeWidth={1.8}
              fill="url(#probAGrad)"
              dot={false}
              isAnimationActive={false}
              connectNulls
            />

            <Area
              type="monotone"
              dataKey="probB"
              stroke="#fb923c"
              strokeWidth={2.2}
              fill="url(#probBGrad)"
              dot={<CurveDot />}
              activeDot={{ r: 4, stroke: '#fff', strokeWidth: 1.5 }}
              isAnimationActive={false}
              connectNulls
            />

            {simulation && (
              <Line
                type="monotone"
                dataKey="ghostProbB"
                stroke="#a78bfa"
                strokeWidth={2.2}
                strokeDasharray="5 4"
                dot={{ r: 3, fill: '#a78bfa', strokeWidth: 0 }}
                isAnimationActive={false}
                connectNulls
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
