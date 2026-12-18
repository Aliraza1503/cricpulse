import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Globe,
  KeyRound,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type { LiveApiConfig, LiveMatchSummary } from '../types/match';

interface LiveApiModalProps {
  open: boolean;
  liveConfig: LiveApiConfig | null;
  liveMatches: LiveMatchSummary[];
  liveError: string | null;
  activeMatchId: string;
  onClose: () => void;
  onSaveKey: (apiKey: string, adminToken?: string) => Promise<void>;
  onRefreshMatches: () => Promise<void>;
  onSelectLiveMatch: (matchId: string) => Promise<void>;
}

export const LiveApiModal: React.FC<LiveApiModalProps> = ({
  open,
  liveConfig,
  liveMatches,
  liveError,
  activeMatchId,
  onClose,
  onSaveKey,
  onRefreshMatches,
  onSelectLiveMatch,
}) => {
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [adminTokenInput, setAdminTokenInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [formatFilter, setFormatFilter] = useState<'all' | 't20' | 'odi' | 'test'>('all');

  const formatCounts = useMemo(() => {
    return {
      all: liveMatches.length,
      test: liveMatches.filter((m) => m.matchType.toLowerCase().includes('test')).length,
      odi: liveMatches.filter((m) => m.matchType.toLowerCase().includes('odi')).length,
      t20: liveMatches.filter((m) => m.matchType.toLowerCase().includes('t20')).length,
    };
  }, [liveMatches]);

  const filteredMatches = useMemo(() => {
    return liveMatches.filter((m) => {
      const q = search.trim().toLowerCase();
      const matchesText =
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.status.toLowerCase().includes(q) ||
        m.venue.toLowerCase().includes(q);
      const matchesFmt =
        formatFilter === 'all' || m.matchType.toLowerCase().includes(formatFilter);
      return matchesText && matchesFmt;
    });
  }, [liveMatches, search, formatFilter]);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveKey(apiKeyInput, adminTokenInput || undefined);
      setApiKeyInput('');
    } finally {
      setSaving(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshMatches();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-white/10 bg-[#11141c] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Globe className="h-4 w-4 text-zinc-300" />
            <div>
              <h2 className="text-sm font-semibold text-white">
                Live Cricket Matches Feed (CricketData.org)
              </h2>
              <p className="text-xs text-zinc-400">
                Browse live Test, ODI, and T20 matches
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 transition hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* API Key Bar */}
        <div className="border-b border-white/[0.08] bg-[#0c0e14] px-5 py-3.5">
          <form onSubmit={handleSave} className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <KeyRound className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  liveConfig?.configured
                    ? `API Key Active (${liveConfig.maskedKey}) — paste new key to replace`
                    : 'Paste your free CricketData.org API key...'
                }
                className="w-full rounded-md border border-white/10 bg-[#141822] py-1.5 pl-8 pr-3 text-xs text-white placeholder-zinc-500 outline-none focus:border-orange-500/70"
              />
            </div>

            <button
              type="submit"
              disabled={saving || !apiKeyInput.trim()}
              className="rounded-md bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-50"
            >
              {saving ? 'Connecting...' : 'Save & Fetch'}
            </button>

            {liveConfig?.locked && (
              <input
                type="password"
                value={adminTokenInput}
                onChange={(e) => setAdminTokenInput(e.target.value)}
                placeholder="Admin token"
                className="w-36 rounded-md border border-white/10 bg-[#141822] px-2.5 py-1.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-orange-500/70"
              />
            )}

            {liveConfig?.configured && (
              <button
                type="button"
                onClick={handleRefresh}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#161a24] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-white/25"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            )}
          </form>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
            <span>
              Need a free key?{' '}
              <a
                href="https://cricketdata.org/"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-orange-400 hover:underline"
              >
                Get free CricketData.org key (100 hits/day)
                <ExternalLink className="h-3 w-3" />
              </a>
            </span>

            {liveConfig?.configured && liveConfig.quota && (
              <span className="inline-flex items-center gap-1 font-mono text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Quota: {liveConfig.quota.hitsToday ?? 0} / {liveConfig.quota.hitsLimit ?? 100} today
              </span>
            )}
          </div>

          {liveError && (
            <div className="mt-2 rounded border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-300">
              {liveError}
            </div>
          )}
        </div>

        {/* Search + Filter */}
        {liveConfig?.configured && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-5 py-2.5">
            <div className="relative min-w-[200px] flex-1">
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search teams..."
                className="w-full rounded-md border border-white/[0.08] bg-[#0c0e14] py-1.5 pl-8 pr-3 text-xs text-zinc-200 placeholder-zinc-500 outline-none focus:border-white/25"
              />
            </div>
            <div className="flex items-center gap-1">
              {(['all', 'test', 'odi', 't20'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setFormatFilter(fmt)}
                  className={`rounded px-2.5 py-1 text-[11px] font-semibold uppercase transition ${
                    formatFilter === fmt
                      ? 'bg-[#202636] text-white'
                      : 'text-zinc-500 hover:text-zinc-200'
                  }`}
                >
                  {fmt} ({formatCounts[fmt]})
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Matches List */}
        <div className="custom-scrollbar flex-1 divide-y divide-white/[0.06] overflow-y-auto">
          {!liveConfig?.configured ? (
            <div className="p-8 text-center text-xs text-zinc-400">
              <p className="font-medium text-zinc-200">
                Connect your CricketData API key to browse all live matches
              </p>
              <p className="mt-1 text-zinc-500">
                Or set <code>CRICKET_API_KEY</code> in server environment variables.
              </p>
            </div>
          ) : filteredMatches.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-500">
              {liveMatches.length === 0
                ? 'API connected, but 0 matches returned right now.'
                : `No ${formatFilter.toUpperCase()} matches matched. Click ALL (${formatCounts.all}).`}
            </div>
          ) : (
            filteredMatches.map((m) => {
              const isLive = m.matchStarted && !m.matchEnded;
              const isSelected = m.id === activeMatchId;
              return (
                <div
                  key={m.id}
                  className={`flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-white/[0.02] ${
                    isSelected ? 'bg-white/[0.04]' : ''
                  }`}
                >
                  <div className="min-w-[240px] flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#1a1f2c] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-zinc-300">
                        {m.matchType}
                      </span>
                      {isLive ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                          LIVE
                        </span>
                      ) : m.matchEnded ? (
                        <span className="text-[10px] font-medium text-zinc-500">
                          COMPLETED
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium text-amber-400">
                          UPCOMING
                        </span>
                      )}
                      <span className="text-xs font-semibold text-white">{m.name}</span>
                    </div>

                    {m.scores.length > 0 && (
                      <div className="mb-1 flex flex-wrap gap-3 font-mono text-xs tabular-nums text-zinc-300">
                        {m.scores.map((sc, idx) => (
                          <span key={idx}>
                            <span className="text-zinc-500">{sc.inning}:</span>{' '}
                            <strong className="text-white">
                              {sc.runs}/{sc.wickets}
                            </strong>{' '}
                            <span className="text-zinc-500">({sc.overs})</span>
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="text-[11px] text-orange-400">{m.status}</div>
                  </div>

                  <button
                    type="button"
                    onClick={async () => {
                      await onSelectLiveMatch(m.id);
                      onClose();
                    }}
                    className="rounded-md bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-white"
                  >
                    {isSelected ? 'Viewing' : 'Load'}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
