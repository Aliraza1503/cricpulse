import React, { useState } from 'react';
import { BookmarkPlus, ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import type { MatchSnapshot, SavedSimulation, SimulationResult } from '../types/match';

interface WhatIfSimulatorProps {
  snapshot: MatchSnapshot;
  simulation: SimulationResult | null;
  loading: boolean;
  onSimulate: (payload: {
    mode: 'ball' | 'over';
    outcome?: string;
    overPreset?: string;
    customRuns?: number;
    customWickets?: number;
    save?: boolean;
    scenarioName?: string;
  }) => Promise<void>;
  onClearSimulation: () => void;
  onLoadSavedSimulation: (sim: SavedSimulation) => void;
}

const BALL_OUTCOMES = [
  { key: '0', label: '0', cls: 'border-white/[0.08] bg-[#161a24] text-zinc-300 hover:border-white/25' },
  { key: '1', label: '1', cls: 'border-white/[0.08] bg-[#161a24] text-zinc-200 hover:border-white/25' },
  { key: '2', label: '2', cls: 'border-white/[0.08] bg-[#161a24] text-zinc-200 hover:border-white/25' },
  { key: '4', label: '4', cls: 'border-sky-400/40 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25' },
  { key: '6', label: '6', cls: 'border-orange-400/40 bg-orange-500/15 text-orange-300 hover:bg-orange-500/25' },
  { key: 'W', label: 'W', cls: 'border-rose-500/45 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25' },
];

const PRESETS = [
  { id: 'blitz', label: 'Blitz (22r, 0w)' },
  { id: 'assault', label: 'Surge (16r, 0w)' },
  { id: 'steady', label: 'Steady (9r, 0w)' },
  { id: 'squeeze', label: 'Squeeze (4r, 1w)' },
  { id: 'collapse', label: 'Collapse (4r, 2w)' },
];

export const WhatIfSimulator: React.FC<WhatIfSimulatorProps> = ({
  snapshot,
  simulation,
  loading,
  onSimulate,
  onClearSimulation,
  onLoadSavedSimulation,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [customRuns, setCustomRuns] = useState(14);
  const [customWickets, setCustomWickets] = useState(0);
  const [lastRequest, setLastRequest] = useState<Parameters<typeof onSimulate>[0] | null>(null);

  const runSim = async (req: Parameters<typeof onSimulate>[0]) => {
    setLastRequest(req);
    await onSimulate(req);
  };

  const { teamB, savedSimulations } = snapshot;

  return (
    <section className="rounded-lg border border-white/[0.08] bg-[#11141c]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3">
        <div className="flex items-center gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
            What-If Scenario Simulator
          </h2>
          <span className="font-mono text-[11px] text-zinc-500">
            from Ov {snapshot.latestBall?.overBall ?? '0.0'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {simulation && (
            <button
              type="button"
              onClick={onClearSimulation}
              className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#161a24] px-2.5 py-1 text-xs text-zinc-300 transition hover:text-rose-300"
            >
              <Trash2 className="h-3 w-3" />
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#161a24] px-2.5 py-1 text-xs text-zinc-300 hover:text-white"
          >
            {expanded ? (
              <>
                Hide <ChevronUp className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                Show <ChevronDown className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="grid grid-cols-1 gap-4 p-4 xl:grid-cols-12">
          {/* Controls */}
          <div className="space-y-4 xl:col-span-7">
            <div>
              <div className="mb-2 text-[11px] font-medium text-zinc-400">
                Next Delivery Outcome
              </div>
              <div className="grid grid-cols-6 gap-2">
                {BALL_OUTCOMES.map((b) => (
                  <button
                    key={b.key}
                    type="button"
                    disabled={loading}
                    onClick={() => runSim({ mode: 'ball', outcome: b.key })}
                    className={`rounded-md border py-2 font-mono text-xs font-bold transition disabled:opacity-50 ${b.cls}`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-md border border-white/[0.06] bg-[#0c0e14] p-3">
              <div className="mb-2.5 text-[11px] font-medium text-zinc-400">
                Simulate Next Over
              </div>

              <div className="mb-3 flex flex-wrap gap-1.5">
                {PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={loading}
                    onClick={() => runSim({ mode: 'over', overPreset: p.id })}
                    className="rounded border border-white/[0.08] bg-[#151923] px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-white/25 hover:text-white disabled:opacity-50"
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-zinc-400">Runs</span>
                    <span className="font-mono font-semibold text-white">{customRuns}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={36}
                    value={customRuns}
                    onChange={(e) => setCustomRuns(Number(e.target.value))}
                    className="h-1 w-full cursor-pointer accent-orange-500"
                  />
                </div>

                <div className="sm:col-span-4">
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-zinc-400">Wickets</span>
                    <span className="font-mono font-semibold text-white">{customWickets}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={4}
                    value={customWickets}
                    onChange={(e) => setCustomWickets(Number(e.target.value))}
                    className="h-1 w-full cursor-pointer accent-rose-500"
                  />
                </div>

                <div className="sm:col-span-3">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() =>
                      runSim({
                        mode: 'over',
                        customRuns,
                        customWickets,
                      })
                    }
                    className="w-full rounded-md bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-50"
                  >
                    {loading ? 'Running...' : 'Simulate'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Results & Saved */}
          <div className="flex flex-col justify-between gap-3 xl:col-span-5">
            {simulation ? (
              <div className="rounded-md border border-violet-400/30 bg-[#151722] p-3.5">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-violet-300">
                      Projection
                    </div>
                    <div className="text-xs font-semibold text-white">
                      {simulation.scenarioName}
                    </div>
                  </div>
                  {lastRequest && !simulation.savedRecord && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => runSim({ ...lastRequest, save: true })}
                      className="inline-flex items-center gap-1 rounded border border-white/15 bg-[#1d2230] px-2 py-1 text-[11px] font-medium text-zinc-200 hover:text-white"
                    >
                      <BookmarkPlus className="h-3 w-3" />
                      Save
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                  <div className="rounded border border-white/[0.06] bg-[#0e1118] p-2">
                    <div className="text-[10px] text-zinc-500">Actual {teamB.short}</div>
                    <div className="text-base font-bold text-zinc-200">
                      {simulation.baselineProbB.toFixed(1)}%
                    </div>
                  </div>
                  <div className="rounded border border-violet-400/30 bg-[#0e1118] p-2">
                    <div className="text-[10px] text-violet-300">Sim {teamB.short}</div>
                    <div className="text-base font-bold text-violet-200">
                      {simulation.simulatedProbB.toFixed(1)}%
                    </div>
                  </div>
                  <div className="rounded border border-white/[0.06] bg-[#0e1118] p-2">
                    <div className="text-[10px] text-zinc-500">Delta</div>
                    <div
                      className={`text-base font-bold ${
                        simulation.deltaFromCurrentB >= 0
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }`}
                    >
                      {simulation.deltaFromCurrentB >= 0 ? '+' : ''}
                      {simulation.deltaFromCurrentB.toFixed(1)}%
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col justify-center rounded-md border border-dashed border-white/[0.1] bg-[#0c0e14] p-4 text-center text-xs text-zinc-500">
                Select a delivery or over preset to project a dashed Ghost line onto the Win Probability chart.
              </div>
            )}

            <div className="rounded-md border border-white/[0.06] bg-[#0c0e14] p-3">
              <div className="mb-1.5 text-[11px] font-medium text-zinc-400">
                Saved Scenarios
              </div>
              {savedSimulations.length === 0 ? (
                <p className="text-xs text-zinc-600">No saved simulations yet.</p>
              ) : (
                <div className="custom-scrollbar max-h-24 space-y-1 overflow-y-auto pr-1">
                  {savedSimulations.map((sim) => {
                    const simB = Number((100 - sim.simulatedProbA).toFixed(1));
                    const deltaB = Number((-sim.deltaA).toFixed(1));
                    return (
                      <button
                        key={sim.id}
                        type="button"
                        onClick={() => onLoadSavedSimulation(sim)}
                        className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-xs transition hover:bg-white/[0.05]"
                      >
                        <span className="truncate text-zinc-300">
                          Ov {sim.fromOverBall}: {sim.scenarioName}
                        </span>
                        <span
                          className={`ml-2 shrink-0 font-mono text-[11px] font-semibold tabular-nums ${
                            deltaB >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {simB}% ({deltaB >= 0 ? '+' : ''}
                          {deltaB}%)
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
