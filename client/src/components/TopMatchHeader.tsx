import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Globe } from 'lucide-react';
import { AnimatedNumber } from './AnimatedNumber';
import type {
  BallEvent,
  LiveApiConfig,
  LiveMatchSummary,
  MatchSnapshot,
  MatchSummary,
} from '../types/match';

interface TopMatchHeaderProps {
  snapshot: MatchSnapshot;
  matches: MatchSummary[];
  liveMatches: LiveMatchSummary[];
  liveConfig: LiveApiConfig | null;
  connected: boolean;
  reconnecting: boolean;
  onSelectMatch: (matchId: string, source?: 'simulated' | 'live-api') => void;
  onOpenLiveModal: () => void;
}

type OverlayKind = 'FOUR' | 'SIX' | 'WICKET' | 'DOT' | 'MILESTONE';

interface ActiveOverlay {
  key: number;
  kind: OverlayKind;
  title: string;
  subtitle: string;
}

export const TopMatchHeader: React.FC<TopMatchHeaderProps> = ({
  snapshot,
  matches,
  liveMatches,
  liveConfig,
  connected,
  reconnecting,
  onSelectMatch,
  onOpenLiveModal,
}) => {
  const { teamA, teamB, latestBall, overBalls, mlOnline, pubsub, venue } = snapshot;
  const isLiveApiMatch = snapshot.source === 'live-api';
  const maxOvers = snapshot.maxOvers ?? 20;

  const [overlay, setOverlay] = useState<ActiveOverlay | null>(null);
  const [wicketShakeKey, setWicketShakeKey] = useState(0);

  useEffect(() => {
    if (!latestBall) return;

    let next: ActiveOverlay | null = null;
    if (latestBall.isWicket) {
      setWicketShakeKey((k) => k + 1);
      next = {
        key: latestBall.ballIndex,
        kind: 'WICKET',
        title: 'WICKET',
        subtitle: `${latestBall.batter} out • b ${latestBall.bowler}`,
      };
    } else if (latestBall.milestone) {
      next = {
        key: latestBall.ballIndex,
        kind: 'MILESTONE',
        title: `${latestBall.milestone === 'CENTURY' ? '100' : '50'}`,
        subtitle: `${latestBall.batter} (${latestBall.batterRuns}* off ${latestBall.batterBalls})`,
      };
    } else if (latestBall.runs === 6) {
      next = {
        key: latestBall.ballIndex,
        kind: 'SIX',
        title: 'SIX',
        subtitle: `${latestBall.batter} • ${latestBall.bowler}`,
      };
    } else if (latestBall.runs === 4) {
      next = {
        key: latestBall.ballIndex,
        kind: 'FOUR',
        title: 'FOUR',
        subtitle: `${latestBall.batter} • ${latestBall.bowler}`,
      };
    }

    if (next) {
      setOverlay(next);
      const timeout = setTimeout(() => {
        setOverlay((curr) => (curr?.key === next?.key ? null : curr));
      }, 1900);
      return () => clearTimeout(timeout);
    }
  }, [latestBall?.ballIndex]);

  const runsScored = isLiveApiMatch
    ? teamB.score ?? latestBall?.runsScored ?? 0
    : latestBall?.runsScored ?? 0;
  const wicketsLost = isLiveApiMatch
    ? teamB.wickets ?? latestBall?.wicketsLost ?? 0
    : latestBall?.wicketsLost ?? 0;
  const oversDisplay = isLiveApiMatch
    ? teamB.overs ?? latestBall?.oversDisplay ?? '0.0'
    : latestBall?.oversDisplay ?? '0.0';
  const crr = latestBall?.crr ?? 0;
  const rrr =
    latestBall?.rrr ??
    (teamB.target > 0 ? Number(((teamB.target * 6) / (maxOvers * 6)).toFixed(2)) : 0);
  const runsNeeded = teamB.target > 0 ? Math.max(0, teamB.target - runsScored) : 0;
  const ballsRemaining = maxOvers * 6 - (latestBall?.ballsBowled ?? 0);

  let equationText =
    isLiveApiMatch && snapshot.liveStatus
      ? snapshot.liveStatus
      : `${teamB.name} need ${runsNeeded} runs from ${ballsRemaining} balls`;

  if (!isLiveApiMatch) {
    if (runsNeeded === 0 && latestBall) {
      equationText = `${teamB.name} won by ${10 - wicketsLost} wickets`;
    } else if ((ballsRemaining === 0 || wicketsLost >= 10) && runsNeeded > 0) {
      equationText =
        runsNeeded === 1
          ? 'Match Tied — Super Over'
          : `${teamA.name} won by ${runsNeeded - 1} runs`;
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#0a0c10]/95 backdrop-blur-md">
      {/* Slim Top Navigation Bar */}
      <div className="border-b border-white/[0.06]">
        <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-orange-500" />
              <span className="text-sm font-bold tracking-tight text-white">
                CricPulse
              </span>
              <span className="text-xs font-medium text-zinc-500">Match Center</span>
            </div>

            <div className="h-4 w-px bg-white/[0.08]" />

            <select
              aria-label="Select Match"
              value={snapshot.matchId}
              onChange={(e) => {
                const val = e.target.value;
                const isLive = liveMatches.some((m) => m.id === val);
                onSelectMatch(val, isLive ? 'live-api' : 'simulated');
              }}
              className="max-w-[260px] rounded-md border border-white/[0.1] bg-[#11141c] px-2.5 py-1 text-xs font-medium text-zinc-200 outline-none transition hover:border-white/20 focus:border-orange-500/70"
            >
              {liveMatches.length > 0 && (
                <optgroup label="Live Matches (CricketData API)">
                  {liveMatches.map((m) => (
                    <option key={m.id} value={m.id}>
                      [{m.matchType.toUpperCase()}] {m.name}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Simulated T20 Matches">
                {matches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </optgroup>
            </select>

            <button
              type="button"
              onClick={onOpenLiveModal}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#151923] px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:border-white/25 hover:text-white"
            >
              <Globe className="h-3.5 w-3.5 text-zinc-400" />
              {liveConfig?.configured
                ? `Live Matches (${liveMatches.length})`
                : 'Connect Live API'}
            </button>
          </div>

          <div className="flex items-center gap-4 text-[11px] text-zinc-400">
            <span className="hidden lg:inline">{venue}</span>
            <span
              title={`ML: ${mlOnline ? 'FastAPI' : 'Fallback'} • Broker: ${pubsub.mode}`}
              className="inline-flex items-center gap-1.5 font-medium text-zinc-300"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  connected ? 'bg-emerald-500' : 'bg-rose-500'
                }`}
              />
              {connected ? 'Live' : reconnecting ? 'Reconnecting' : 'Offline'}
              <span className="text-zinc-600">•</span>
              <span className="text-zinc-400">
                {mlOnline ? 'ML Ready' : 'ML Fallback'}
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Main Editorial Scoreboard Strip */}
      <div className="mx-auto max-w-[1520px] px-4 py-3 sm:px-6">
        <div className="relative rounded-lg border border-white/[0.08] bg-[#11141c] px-4 py-3">
          <AnimatePresence>
            {overlay && <EventToast key={overlay.key} overlay={overlay} />}
          </AnimatePresence>

          <div className="grid grid-cols-1 items-center gap-4 lg:grid-cols-12">
            {/* Teams & Scores */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-7 lg:gap-6">
              {/* Team A */}
              <div className="flex items-center justify-between gap-3 border-l-2 border-sky-400 pl-3">
                <div className="flex items-center gap-2.5">
                  <TeamBadge short={teamA.short} img={teamA.img} />
                  <div>
                    <div className="text-sm font-semibold text-zinc-200">
                      {teamA.name}
                    </div>
                    <div className="text-[11px] text-zinc-500">1st Innings</div>
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="text-lg font-bold text-zinc-200">
                    {teamA.score}/{teamA.wickets}
                  </div>
                  <div className="text-[11px] text-zinc-500">{teamA.overs} ov</div>
                </div>
              </div>

              {/* Team B */}
              <div className="flex items-center justify-between gap-3 border-l-2 border-orange-400 pl-3">
                <div className="flex items-center gap-2.5">
                  <TeamBadge short={teamB.short} img={teamB.img} />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">
                        {teamB.name}
                      </span>
                      {teamB.target > 0 && (
                        <span className="text-[11px] font-medium text-zinc-400">
                          Tgt {teamB.target}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-medium text-orange-400">
                      {equationText}
                    </div>
                  </div>
                </div>

                <div className="text-right font-mono tabular-nums">
                  <div className="flex items-baseline justify-end text-2xl font-bold text-white">
                    <AnimatedNumber value={runsScored} decimals={0} />
                    <span className="mx-0.5 text-zinc-500">/</span>
                    <motion.span
                      key={wicketShakeKey}
                      animate={
                        wicketShakeKey > 0
                          ? { x: [0, -4, 4, -2, 2, 0], color: ['#ef4444', '#ffffff'] }
                          : {}
                      }
                      transition={{ duration: 0.35 }}
                    >
                      {wicketsLost}
                    </motion.span>
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    {oversDisplay}
                    {snapshot.matchType !== 'test' && ` / ${maxOvers}.0 ov`}
                  </div>
                </div>
              </div>
            </div>

            {/* Matchup & This Over Strip */}
            <div className="flex flex-col gap-2 border-t border-white/[0.06] pt-3 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-4 font-mono tabular-nums text-zinc-400">
                  <span>
                    CRR <strong className="text-zinc-100">{crr.toFixed(2)}</strong>
                  </span>
                  {rrr > 0 && (
                    <span>
                      RRR{' '}
                      <strong
                        className={rrr > crr ? 'text-rose-400' : 'text-emerald-400'}
                      >
                        {rrr.toFixed(2)}
                      </strong>
                    </span>
                  )}
                </div>

                {latestBall && (
                  <div className="text-xs text-zinc-400">
                    <span className="font-medium text-zinc-100">{latestBall.batter}*</span>{' '}
                    <span className="font-mono tabular-nums text-zinc-300">
                      {latestBall.batterRuns}({latestBall.batterBalls})
                    </span>
                    <span className="mx-1.5 text-zinc-600">•</span>
                    <span>{latestBall.bowler}</span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="mr-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  This Over
                </span>
                {Array.from({ length: 6 }).map((_, idx) => {
                  const b = overBalls[idx];
                  if (!b) {
                    return (
                      <span
                        key={`empty-${idx}`}
                        className="flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-white/[0.1] font-mono text-[10px] text-zinc-600"
                      >
                        ·
                      </span>
                    );
                  }
                  return <BallChip key={b.ballIndex} ball={b} />;
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};

const TeamBadge: React.FC<{ short: string; img?: string }> = ({ short, img }) => (
  <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded bg-[#1a1e29] font-mono text-[11px] font-bold text-zinc-200">
    {img ? <img src={img} alt={short} className="h-full w-full object-cover" /> : short}
  </div>
);

const BallChip: React.FC<{ ball: BallEvent }> = ({ ball }) => {
  let cls = 'border-white/[0.1] bg-[#181c26] text-zinc-200';
  let label = String(ball.runs);

  if (ball.isWicket) {
    cls = 'border-rose-500/60 bg-rose-500/20 text-rose-300';
    label = 'W';
  } else if (ball.runs === 6) {
    cls = 'border-orange-500/60 bg-orange-500/20 text-orange-300';
  } else if (ball.runs === 4) {
    cls = 'border-sky-400/60 bg-sky-400/20 text-sky-300';
  } else if (ball.runs === 0) {
    cls = 'border-white/[0.06] bg-[#13161f] text-zinc-500';
    label = '•';
  }

  return (
    <motion.span
      initial={{ scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ duration: 0.18 }}
      title={`${ball.overBall}: ${ball.commentary}`}
      className={`flex h-6 w-6 items-center justify-center rounded-full border font-mono text-[11px] font-semibold tabular-nums ${cls}`}
    >
      {label}
    </motion.span>
  );
};

const EventToast: React.FC<{ overlay: ActiveOverlay }> = ({ overlay }) => {
  const accent: Record<OverlayKind, string> = {
    FOUR: 'border-sky-400/50 bg-[#0f1724] text-sky-300',
    SIX: 'border-orange-400/60 bg-[#1c130d] text-orange-300',
    WICKET: 'border-rose-500/60 bg-[#1e1014] text-rose-300',
    MILESTONE: 'border-emerald-400/50 bg-[#0e1b16] text-emerald-300',
    DOT: 'border-white/10 bg-[#161a24] text-zinc-300',
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.18 }}
      className={`pointer-events-none absolute right-3 top-2.5 z-20 flex items-center gap-2 rounded-md border px-3 py-1.5 shadow-lg ${accent[overlay.kind]}`}
    >
      <span className="font-mono text-xs font-bold tracking-wider">{overlay.title}</span>
      <span className="text-[11px] text-zinc-300">{overlay.subtitle}</span>
    </motion.div>
  );
};
