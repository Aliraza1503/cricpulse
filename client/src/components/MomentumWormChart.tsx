import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { MatchSnapshot } from '../types/match';

interface MomentumWormChartProps {
  snapshot: MatchSnapshot;
}

export const MomentumWormChart: React.FC<MomentumWormChartProps> = ({ snapshot }) => {
  const { teamA, teamB, timeline, source } = snapshot;
  const isLiveApi = source === 'live-api';

  const { wormData, rpoData } = useMemo(() => {
    if (isLiveApi) {
      const liveWorm = (teamA.worm || []).map((w, idx) => ({
        over: `Inn ${idx + 1}`,
        overNum: `Inn ${idx + 1}`,
        teamACum: w.cumulativeRuns,
        teamBCum: idx === teamA.worm.length - 1 ? teamB.score ?? w.cumulativeRuns : null,
      }));

      const liveInningsBars = (teamA.worm || []).map((w) => ({
        over: `Inn ${w.over}`,
        runs: w.runsInOver,
        wickets: w.wicketsInOver,
        momentum: 0,
      }));

      return { wormData: liveWorm, rpoData: liveInningsBars };
    }

    const teamBByOver = new Map<
      number,
      { runsInOver: number; wicketsInOver: number; cumulativeRuns: number; avgMomentum: number }
    >();

    for (const ball of timeline) {
      const ov = ball.over + 1;
      const prev = teamBByOver.get(ov) || {
        runsInOver: 0,
        wicketsInOver: 0,
        cumulativeRuns: ball.runsScored,
        avgMomentum: 0,
      };
      prev.runsInOver += ball.runs;
      prev.wicketsInOver += ball.isWicket ? 1 : 0;
      prev.cumulativeRuns = ball.runsScored;
      prev.avgMomentum = ball.ml.momentum_score;
      teamBByOver.set(ov, prev);
    }

    const worm = teamA.worm.map((aOver) => {
      const bOver = teamBByOver.get(aOver.over);
      return {
        over: `Ov ${aOver.over}`,
        overNum: aOver.over,
        teamACum: aOver.cumulativeRuns,
        teamBCum: bOver ? bOver.cumulativeRuns : null,
      };
    });

    const rpo = Array.from(teamBByOver.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([ov, stats]) => ({
        over: `${ov}`,
        runs: stats.runsInOver,
        wickets: stats.wicketsInOver,
        momentum: stats.avgMomentum,
      }));

    return { wormData: worm, rpoData: rpo };
  }, [isLiveApi, teamA.worm, teamB.score, timeline]);

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      {/* Worm Comparison Chart */}
      <div className="rounded-lg border border-white/[0.08] bg-[#11141c] p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
            {isLiveApi ? 'Innings Progression' : 'Worm Comparison'}
          </h3>
          <div className="flex items-center gap-3 text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-sky-400" />
              {teamA.short}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-orange-400" />
              {teamB.short}
            </span>
          </div>
        </div>

        <div className="h-52 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={wormData} margin={{ top: 6, right: 8, left: -20, bottom: 2 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
              <XAxis
                dataKey="overNum"
                stroke="#3f3f46"
                tick={{ fill: '#71717a', fontSize: 11 }}
              />
              <YAxis stroke="#3f3f46" tick={{ fill: '#71717a', fontSize: 11 }} />
              <Tooltip
                cursor={{ stroke: 'rgba(255, 255, 255, 0.2)', strokeWidth: 1 }}
                contentStyle={{
                  backgroundColor: '#0d1017',
                  borderColor: 'rgba(255, 255, 255, 0.1)',
                  borderRadius: '0.375rem',
                  fontSize: '12px',
                  color: '#f4f4f5',
                }}
                labelStyle={{ color: '#a1a1aa', fontWeight: 600 }}
                itemStyle={{ color: '#f4f4f5' }}
              />
              <Line
                type="monotone"
                dataKey="teamACum"
                name={`${teamA.short} Runs`}
                stroke="#38bdf8"
                strokeWidth={1.8}
                strokeDasharray="4 3"
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="teamBCum"
                name={`${teamB.short} Runs`}
                stroke="#fb923c"
                strokeWidth={2.4}
                dot={{ r: 2.5, fill: '#fb923c' }}
                isAnimationActive={false}
                connectNulls={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Runs Per Over Bar Chart */}
      <div className="rounded-lg border border-white/[0.08] bg-[#11141c] p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
            {isLiveApi ? 'Innings Runs' : `Runs Per Over (${teamB.short})`}
          </h3>
          <div className="flex items-center gap-3 text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-emerald-400" />
              Surge
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-zinc-400" />
              Par
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-rose-400" />
              Wkt
            </span>
          </div>
        </div>

        <div className="h-52 w-full">
          {rpoData.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-zinc-500">
              Waiting for deliveries...
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rpoData} margin={{ top: 6, right: 8, left: -20, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis
                  dataKey="over"
                  stroke="#3f3f46"
                  tick={{ fill: '#71717a', fontSize: 11 }}
                />
                <YAxis stroke="#3f3f46" tick={{ fill: '#71717a', fontSize: 11 }} />
                <Tooltip
                  cursor={{ fill: 'rgba(255, 255, 255, 0.04)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const item = payload[0].payload as {
                      over: string;
                      runs: number;
                      wickets: number;
                    };
                    return (
                      <div className="rounded-md border border-white/10 bg-[#0d1017] px-2.5 py-1.5 text-xs shadow-xl">
                        <div className="font-mono font-semibold text-white">
                          {isLiveApi ? item.over : `Over ${item.over}`}
                        </div>
                        <div className="mt-0.5 font-mono text-zinc-300">
                          {item.runs} runs • {item.wickets} wkt
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="runs" maxBarSize={42} radius={[3, 3, 0, 0]} isAnimationActive={false}>
                  {rpoData.map((entry, idx) => {
                    let fill = '#a1a1aa';
                    if (isLiveApi) {
                      fill = idx % 2 === 0 ? '#38bdf8' : '#fb923c';
                    } else if (entry.wickets > 0 || entry.runs <= 5) {
                      fill = '#fb7185';
                    } else if (entry.runs >= 12) {
                      fill = '#34d399';
                    }
                    return <Cell key={`cell-${idx}`} fill={fill} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
};
