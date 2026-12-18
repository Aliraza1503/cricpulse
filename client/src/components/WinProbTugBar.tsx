import React from 'react';
import { motion } from 'framer-motion';
import { AnimatedNumber } from './AnimatedNumber';
import type { MatchSnapshot } from '../types/match';

interface WinProbTugBarProps {
  snapshot: MatchSnapshot;
}

export const WinProbTugBar: React.FC<WinProbTugBarProps> = ({ snapshot }) => {
  const { teamA, teamB, latestBall } = snapshot;
  const probA = latestBall?.ml.win_prob_team_a ?? 50.0;
  const probB = latestBall?.ml.win_prob_team_b ?? 50.0;
  const momentum = latestBall?.ml.momentum_score ?? 0;
  const pressure = latestBall?.ml.pressure_index ?? { score: 2.5, label: 'Low' as const };
  const impacts = latestBall?.ml.feature_impact ?? ['Chase underway — even contest'];

  const pressureBadge = {
    Low: 'text-emerald-400',
    Medium: 'text-amber-400',
    High: 'text-orange-400',
    Extreme: 'text-rose-400',
  };

  const momentumPercent = Math.max(4, Math.min(96, ((momentum + 100) / 200) * 100));
  const momentumOwner =
    momentum > 10
      ? `${teamA.short} Edge`
      : momentum < -10
      ? `${teamB.short} Edge`
      : 'Even';

  return (
    <section className="rounded-lg border border-white/[0.08] bg-[#11141c]">
      {/* Win Probability Bar */}
      <div className="p-4">
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-sky-400">
              {teamA.name}
            </span>
            <AnimatedNumber
              value={probA}
              decimals={1}
              suffix="%"
              className="font-mono text-xl font-bold text-white"
            />
          </div>

          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Win Probability
          </span>

          <div className="flex items-baseline gap-2.5">
            <AnimatedNumber
              value={probB}
              decimals={1}
              suffix="%"
              className="font-mono text-xl font-bold text-white"
            />
            <span className="text-xs font-semibold uppercase tracking-wider text-orange-400">
              {teamB.name}
            </span>
          </div>
        </div>

        <div className="relative h-2 w-full overflow-hidden rounded-full bg-zinc-800">
          <motion.div
            className="absolute left-0 top-0 h-full bg-sky-400"
            initial={false}
            animate={{ width: `${probA}%` }}
            transition={{ type: 'spring', stiffness: 150, damping: 24 }}
          />
          <motion.div
            className="absolute right-0 top-0 h-full bg-orange-400"
            initial={false}
            animate={{ width: `${probB}%` }}
            transition={{ type: 'spring', stiffness: 150, damping: 24 }}
          />
          <div className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-white/40" />
        </div>
      </div>

      {/* Hairline-Divided Telemetry Strip */}
      <div className="grid grid-cols-1 divide-y divide-white/[0.06] border-t border-white/[0.06] md:grid-cols-12 md:divide-x md:divide-y-0">
        {/* 2-Over Momentum */}
        <div className="px-4 py-3 md:col-span-4">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-medium text-zinc-400">2-Over Momentum</span>
            <span className="font-mono font-semibold tabular-nums text-zinc-200">
              {momentum > 0 ? `+${momentum.toFixed(0)}` : momentum.toFixed(0)}{' '}
              <span className="font-sans text-[11px] font-normal text-zinc-500">
                ({momentumOwner})
              </span>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] font-semibold text-orange-400">
              {teamB.short}
            </span>
            <div className="relative h-1.5 flex-1 rounded-full bg-zinc-800">
              <div className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-zinc-600" />
              <motion.div
                className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white"
                initial={false}
                animate={{ left: `${momentumPercent}%` }}
                transition={{ type: 'spring', stiffness: 180, damping: 22 }}
              />
            </div>
            <span className="font-mono text-[10px] font-semibold text-sky-400">
              {teamA.short}
            </span>
          </div>
        </div>

        {/* Pressure Index */}
        <div className="flex items-center justify-between px-4 py-3 md:col-span-3">
          <div>
            <div className="text-xs font-medium text-zinc-400">Pressure Index</div>
            <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-white">
              {pressure.score.toFixed(1)}
              <span className="text-xs font-normal text-zinc-500"> / 10</span>
            </div>
          </div>
          <span
            className={`font-mono text-xs font-bold uppercase tracking-wider ${
              pressureBadge[pressure.label]
            }`}
          >
            {pressure.label}
          </span>
        </div>

        {/* Key Feature Drivers */}
        <div className="px-4 py-3 md:col-span-5">
          <div className="mb-1.5 text-xs font-medium text-zinc-400">
            Key Probability Drivers
          </div>
          <div className="flex flex-wrap gap-1.5">
            {impacts.slice(0, 3).map((reason, idx) => {
              const isPos = reason.trim().startsWith('+');
              const isNeg = reason.trim().startsWith('-');
              return (
                <span
                  key={`${reason}-${idx}`}
                  className={`rounded border px-2 py-0.5 font-mono text-[11px] ${
                    isPos
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : isNeg
                      ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                      : 'border-white/[0.08] bg-[#161a24] text-zinc-300'
                  }`}
                >
                  {reason}
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
