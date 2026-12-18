import React from 'react';
import { motion } from 'framer-motion';
import type { BallEvent } from '../types/match';

interface CommentaryFeedProps {
  timeline: BallEvent[];
  teamBShort: string;
}

function getBallTag(ball: BallEvent) {
  if (ball.isWicket) {
    return { cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40', label: 'W' };
  }
  if (ball.runs === 6) {
    return { cls: 'bg-orange-500/20 text-orange-300 border-orange-500/40', label: '6' };
  }
  if (ball.runs === 4) {
    return { cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40', label: '4' };
  }
  if (ball.runs === 0) {
    return { cls: 'bg-zinc-800/80 text-zinc-500 border-white/[0.06]', label: '•' };
  }
  return {
    cls: 'bg-zinc-800 text-zinc-200 border-white/[0.08]',
    label: String(ball.runs),
  };
}

export const CommentaryFeed: React.FC<CommentaryFeedProps> = ({
  timeline,
  teamBShort,
}) => {
  const reversed = [...timeline].reverse();

  return (
    <aside className="flex h-full max-h-[820px] flex-col rounded-lg border border-white/[0.08] bg-[#11141c]">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
          Ball-by-Ball Commentary
        </h2>
        <span className="font-mono text-[11px] tabular-nums text-zinc-500">
          {timeline.length} balls
        </span>
      </div>

      <div className="custom-scrollbar flex-1 divide-y divide-white/[0.06] overflow-y-auto">
        {reversed.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center px-4 text-center text-xs text-zinc-500">
            Press Play or scrub the timeline to view live commentary.
          </div>
        ) : (
          reversed.map((ball, idx) => {
            const swingB = ball.probDeltaB;
            const isPos = swingB >= 0;
            const tag = getBallTag(ball);
            const isLatest = idx === 0;

            return (
              <motion.div
                key={ball.ballIndex}
                initial={isLatest ? { opacity: 0, y: -6 } : false}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
                className={`px-4 py-3 ${isLatest ? 'bg-white/[0.025]' : ''}`}
              >
                <div className="mb-1 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold tabular-nums text-zinc-400">
                      {ball.overBall}
                    </span>
                    <span
                      className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded border px-1 font-mono text-[11px] font-bold ${tag.cls}`}
                    >
                      {tag.label}
                    </span>
                    {ball.milestone && (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        {ball.milestone}
                      </span>
                    )}
                    <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                      {ball.runsScored}/{ball.wicketsLost}
                    </span>
                  </div>

                  <span
                    className={`font-mono text-[11px] font-semibold tabular-nums ${
                      isPos ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {isPos ? '+' : ''}
                    {swingB.toFixed(1)}% {teamBShort}
                  </span>
                </div>

                <p className="text-xs leading-relaxed text-zinc-200">{ball.commentary}</p>
              </motion.div>
            );
          })
        )}
      </div>
    </aside>
  );
};
