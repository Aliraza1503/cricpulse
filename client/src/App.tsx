import React, { useCallback, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { TopMatchHeader } from './components/TopMatchHeader';
import { PlaybackBar } from './components/PlaybackBar';
import { WinProbTugBar } from './components/WinProbTugBar';
import { WinProbChart } from './components/WinProbChart';
import { MomentumWormChart } from './components/MomentumWormChart';
import { CommentaryFeed } from './components/CommentaryFeed';
import { WhatIfSimulator } from './components/WhatIfSimulator';
import { LoadingSkeleton } from './components/LoadingSkeleton';
import { LiveApiModal } from './components/LiveApiModal';
import type {
  BallEvent,
  LiveApiConfig,
  LiveMatchSummary,
  MatchSnapshot,
  MatchSummary,
  SavedSimulation,
  SimulationResult,
} from './types/match';

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

export function App() {
  const [snapshot, setSnapshot] = useState<MatchSnapshot | null>(null);
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [liveMatches, setLiveMatches] = useState<LiveMatchSummary[]>([]);
  const [liveConfig, setLiveConfig] = useState<LiveApiConfig | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveModalOpen, setLiveModalOpen] = useState(false);

  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [simulation, setSimulation] = useState<SimulationResult | null>(null);
  const [simLoading, setSimLoading] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  const fetchInitialData = useCallback(async (forceLiveRefresh = false) => {
    try {
      setError(null);
      const [matchesRes, stateRes] = await Promise.all([
        fetch(`${API_BASE}/api/matches${forceLiveRefresh ? '?refresh=1' : ''}`),
        fetch(`${API_BASE}/api/state`),
      ]);
      if (!matchesRes.ok || !stateRes.ok) {
        throw new Error('Gateway service is unavailable.');
      }
      const matchesJson = await matchesRes.json();
      const stateJson: MatchSnapshot = await stateRes.json();
      setMatches(matchesJson.matches || []);
      setLiveMatches(matchesJson.liveMatches || []);
      setLiveConfig(matchesJson.liveConfig || null);
      setLiveError(matchesJson.liveError || null);
      setSnapshot(stateJson);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to connect to CricPulse Gateway.'
      );
    }
  }, []);

  useEffect(() => {
    fetchInitialData();

    const socketUrl = import.meta.env.VITE_WS_URL || undefined;
    const socket = io(socketUrl as string, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      setReconnecting(false);
      setError(null);
    });

    socket.on('disconnect', () => {
      setConnected(false);
      setReconnecting(true);
    });

    socket.on('connect_error', () => {
      setConnected(false);
      setReconnecting(true);
    });

    socket.on('match_state', (nextSnapshot: MatchSnapshot) => {
      setSnapshot(nextSnapshot);
    });

    socket.on(
      'ball_update',
      (payload: {
        matchId: string;
        currentBallIndex: number;
        totalBalls: number;
        isPlaying: boolean;
        speed: 1 | 2 | 5;
        ball: BallEvent;
        overBalls: BallEvent[];
      }) => {
        setSnapshot((prev) => {
          if (!prev || prev.matchId !== payload.matchId) return prev;
          const alreadyHas = prev.timeline.some(
            (b) => b.ballIndex === payload.ball.ballIndex
          );
          const nextTimeline = alreadyHas
            ? prev.timeline
            : [...prev.timeline, payload.ball];
          return {
            ...prev,
            currentBallIndex: payload.currentBallIndex,
            totalBalls: payload.totalBalls,
            isPlaying: payload.isPlaying,
            speed: payload.speed,
            latestBall: payload.ball,
            currentOver: payload.ball.over,
            overBalls: payload.overBalls,
            timeline: nextTimeline,
          };
        });
      }
    );

    return () => {
      socket.disconnect();
    };
  }, [fetchInitialData]);

  const handleTogglePlay = async () => {
    if (!snapshot) return;
    const endpoint = snapshot.isPlaying ? '/api/playback/pause' : '/api/playback/play';
    await fetch(`${API_BASE}${endpoint}`, { method: 'POST' });
  };

  const handleChangeSpeed = async (speed: 1 | 2 | 5) => {
    await fetch(`${API_BASE}/api/playback/speed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ speed }),
    });
  };

  const handleNextOver = async () => {
    setSimulation(null);
    const res = await fetch(`${API_BASE}/api/playback/next-over`, { method: 'POST' });
    if (res.ok) setSnapshot(await res.json());
  };

  const handleSeek = async (ballIndex: number) => {
    setSimulation(null);
    const res = await fetch(`${API_BASE}/api/playback/seek`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ballIndex }),
    });
    if (res.ok) setSnapshot(await res.json());
  };

  const handleSelectMatch = async (
    matchId: string,
    source: 'simulated' | 'live-api' = 'simulated'
  ) => {
    setSimulation(null);
    const res = await fetch(`${API_BASE}/api/match/select`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matchId, source }),
    });
    if (res.ok) setSnapshot(await res.json());
  };

  const handleSaveLiveKey = async (apiKey: string, adminToken?: string) => {
    setLiveError(null);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (adminToken) headers['x-admin-token'] = adminToken;
    const res = await fetch(`${API_BASE}/api/live/config`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ apiKey }),
    });
    const data = await res.json();
    if (!res.ok) {
      setLiveError(data.error || 'Failed to save API key');
      return;
    }
    setLiveConfig(data.liveConfig);
    setLiveMatches(data.liveMatches || []);
    setLiveError(data.liveError || null);
  };

  const handleRefreshLiveMatches = async () => {
    const res = await fetch(`${API_BASE}/api/matches?refresh=1`);
    if (res.ok) {
      const data = await res.json();
      setLiveMatches(data.liveMatches || []);
      setLiveConfig(data.liveConfig || null);
      setLiveError(data.liveError || null);
    }
  };

  const handleRefreshActiveLiveMatch = async () => {
    const res = await fetch(`${API_BASE}/api/live/refresh`, { method: 'POST' });
    if (res.ok) setSnapshot(await res.json());
  };

  const handleSimulate = async (payload: {
    mode: 'ball' | 'over';
    outcome?: string;
    overPreset?: string;
    customRuns?: number;
    customWickets?: number;
    save?: boolean;
    scenarioName?: string;
  }) => {
    if (!snapshot) return;
    if (snapshot.isPlaying && snapshot.source !== 'live-api') {
      await fetch(`${API_BASE}/api/playback/pause`, { method: 'POST' });
    }
    setSimLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          fromBallIndex: snapshot.currentBallIndex,
        }),
      });
      if (!res.ok) throw new Error('Simulation failed');
      const result: SimulationResult = await res.json();
      setSimulation(result);
      if (result.savedRecord) {
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                savedSimulations: [result.savedRecord!, ...prev.savedSimulations],
              }
            : prev
        );
      }
    } finally {
      setSimLoading(false);
    }
  };

  const handleLoadSavedSimulation = async (sim: SavedSimulation) => {
    if (snapshot?.source !== 'live-api') {
      await handleSeek(sim.fromBallIndex);
    }
    const ghostPoints = sim.payload?.ghostPoints || [];
    setSimulation({
      matchId: sim.matchId,
      fromBallIndex: sim.fromBallIndex,
      fromOverBall: sim.fromOverBall,
      scenarioName: sim.scenarioName,
      baselineProbA: sim.actualProbA,
      baselineProbB: Number((100 - sim.actualProbA).toFixed(1)),
      actualFutureProbA: sim.actualProbA,
      actualFutureProbB: Number((100 - sim.actualProbA).toFixed(1)),
      simulatedProbA: sim.simulatedProbA,
      simulatedProbB: Number((100 - sim.simulatedProbA).toFixed(1)),
      deltaFromCurrentA: sim.deltaA,
      deltaFromCurrentB: Number((-sim.deltaA).toFixed(1)),
      deltaVsActualA: sim.deltaA,
      ghostPoints,
      savedRecord: sim,
    });
  };

  if (error && !snapshot) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-md rounded-xl border border-rose-500/40 bg-slate-900/90 p-6 text-center shadow-2xl">
          <AlertTriangle className="mx-auto mb-3 h-10 w-10 text-rose-400" />
          <h1 className="text-lg font-bold text-white">Connection Error</h1>
          <p className="mt-1 text-sm text-slate-400">{error}</p>
          <button
            type="button"
            onClick={() => fetchInitialData()}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400"
          >
            <RefreshCw className="h-4 w-4" />
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (!snapshot) {
    return <LoadingSkeleton />;
  }

  return (
    <div className="min-h-screen pb-10">
      <TopMatchHeader
        snapshot={snapshot}
        matches={matches}
        liveMatches={liveMatches}
        liveConfig={liveConfig}
        connected={connected}
        reconnecting={reconnecting}
        onSelectMatch={handleSelectMatch}
        onOpenLiveModal={() => setLiveModalOpen(true)}
      />

      <LiveApiModal
        open={liveModalOpen}
        liveConfig={liveConfig}
        liveMatches={liveMatches}
        liveError={liveError}
        activeMatchId={snapshot.matchId}
        onClose={() => setLiveModalOpen(false)}
        onSaveKey={handleSaveLiveKey}
        onRefreshMatches={handleRefreshLiveMatches}
        onSelectLiveMatch={(matchId) => handleSelectMatch(matchId, 'live-api')}
      />

      <main className="mx-auto max-w-[1520px] space-y-3 px-4 pt-3 sm:px-6">
        {reconnecting && (
          <div className="flex items-center justify-between rounded-md border border-amber-500/35 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
            <span>WebSocket connection interrupted — attempting automatic reconnection...</span>
            <button
              type="button"
              onClick={() => fetchInitialData()}
              className="font-semibold underline hover:text-white"
            >
              Sync Now
            </button>
          </div>
        )}

        <PlaybackBar
          source={snapshot.source}
          isPlaying={snapshot.isPlaying}
          speed={snapshot.speed}
          currentBallIndex={snapshot.currentBallIndex}
          totalBalls={snapshot.totalBalls}
          currentOverBall={snapshot.latestBall?.oversDisplay ?? '0.0'}
          onTogglePlay={handleTogglePlay}
          onChangeSpeed={handleChangeSpeed}
          onNextOver={handleNextOver}
          onSeek={handleSeek}
          onRefreshLive={handleRefreshActiveLiveMatch}
        />

        <WinProbTugBar snapshot={snapshot} />

        {/* Main Broadcast Analytics Grid */}
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
          <div className="space-y-3 xl:col-span-8">
            <WinProbChart snapshot={snapshot} simulation={simulation} />
            <MomentumWormChart snapshot={snapshot} />
            <WhatIfSimulator
              snapshot={snapshot}
              simulation={simulation}
              loading={simLoading}
              onSimulate={handleSimulate}
              onClearSimulation={() => setSimulation(null)}
              onLoadSavedSimulation={handleLoadSavedSimulation}
            />
          </div>

          <div className="xl:col-span-4">
            <CommentaryFeed
              timeline={snapshot.timeline}
              teamBShort={snapshot.teamB.short}
            />
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
