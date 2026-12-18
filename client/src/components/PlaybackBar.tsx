import React from 'react';
import { Pause, Play, RefreshCw, RotateCcw, SkipForward } from 'lucide-react';

interface PlaybackBarProps {
  source?: 'simulated' | 'live-api';
  isPlaying: boolean;
  speed: 1 | 2 | 5;
  currentBallIndex: number;
  totalBalls: number;
  currentOverBall: string;
  onTogglePlay: () => void;
  onChangeSpeed: (speed: 1 | 2 | 5) => void;
  onNextOver: () => void;
  onSeek: (ballIndex: number) => void;
  onRefreshLive?: () => void;
}

export const PlaybackBar: React.FC<PlaybackBarProps> = ({
  source = 'simulated',
  isPlaying,
  speed,
  currentBallIndex,
  totalBalls,
  currentOverBall,
  onTogglePlay,
  onChangeSpeed,
  onNextOver,
  onSeek,
  onRefreshLive,
}) => {
  if (source === 'live-api') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#11141c] px-3.5 py-2">
        <div className="flex items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-400">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
            Live API Auto-Sync (15s)
          </span>
          <span className="text-zinc-600">•</span>
          <span className="font-mono text-zinc-400">
            Snapshots: <strong className="text-zinc-200">{totalBalls}</strong>
          </span>
        </div>

        <button
          type="button"
          onClick={onRefreshLive}
          className="inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-3 py-1 text-xs font-semibold text-zinc-950 transition hover:bg-white"
        >
          <RefreshCw className="h-3 w-3" />
          Refresh Now
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#11141c] px-3.5 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onTogglePlay}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
            isPlaying
              ? 'border border-orange-500/40 bg-orange-500/15 text-orange-300 hover:bg-orange-500/25'
              : 'bg-orange-500 text-white hover:bg-orange-400'
          }`}
        >
          {isPlaying ? (
            <>
              <Pause className="h-3.5 w-3.5" />
              Pause
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5 fill-current" />
              Play
            </>
          )}
        </button>

        {/* Speed Segmented Control */}
        <div className="flex items-center rounded-md border border-white/[0.08] bg-[#0a0c10] p-0.5">
          {([1, 2, 5] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onChangeSpeed(s)}
              className={`rounded px-2 py-0.5 font-mono text-xs font-medium transition ${
                speed === s
                  ? 'bg-[#1f2433] text-white'
                  : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              {s}x
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onNextOver}
          className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#161a24] px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-white/20 hover:text-white"
        >
          <SkipForward className="h-3.5 w-3.5" />
          Next Over
        </button>

        <button
          type="button"
          onClick={() => onSeek(0)}
          title="Restart Chase"
          className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#161a24] px-2.5 py-1.5 text-xs font-medium text-zinc-400 transition hover:border-white/20 hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
      </div>

      {/* Clean Scrubber */}
      <div className="flex min-w-[220px] flex-1 items-center gap-3 lg:max-w-lg">
        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
          Timeline
        </span>
        <input
          type="range"
          min={0}
          max={totalBalls}
          value={currentBallIndex}
          onChange={(e) => onSeek(Number(e.target.value))}
          aria-label="Scrub match timeline"
          className="h-1 flex-1 cursor-pointer appearance-none rounded bg-zinc-800 accent-orange-500"
        />
        <span className="w-24 text-right font-mono text-xs tabular-nums text-zinc-300">
          Ov {currentOverBall}{' '}
          <span className="text-zinc-500">
            ({currentBallIndex}/{totalBalls})
          </span>
        </span>
      </div>
    </div>
  );
};
