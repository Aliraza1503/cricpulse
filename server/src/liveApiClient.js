const fs = require('fs');
const path = require('path');

const CONFIG_DIR = path.join(__dirname, '..', 'data');
const CONFIG_FILE = path.join(CONFIG_DIR, 'live-config.json');
const BASE_URL = 'https://api.cricapi.com/v1';

class LiveApiClient {
  constructor() {
    this.apiKey = process.env.CRICKET_API_KEY || '';
    this.lastApiInfo = null;
    this.cachedMatches = [];
    this.lastMatchesFetchAt = 0;
    this._loadPersistedKey();
  }

  _loadPersistedKey() {
    try {
      if (!this.apiKey && fs.existsSync(CONFIG_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
        if (parsed.apiKey) this.apiKey = parsed.apiKey;
      }
    } catch {
      // ignore corrupt config
    }
  }

  setApiKey(nextKey) {
    this.apiKey = String(nextKey || '').trim();
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.writeFileSync(
      CONFIG_FILE,
      JSON.stringify({ apiKey: this.apiKey, updatedAt: new Date().toISOString() }, null, 2)
    );
    this.cachedMatches = [];
    this.lastMatchesFetchAt = 0;
  }

  getConfigStatus() {
    const key = this.apiKey;
    const masked =
      key.length > 8
        ? `${key.slice(0, 4)}••••${key.slice(-4)}`
        : key
        ? '••••'
        : '';
    return {
      configured: Boolean(key),
      maskedKey: masked,
      provider: 'CricketData.org (CricAPI v1)',
      locked: Boolean(process.env.ADMIN_API_TOKEN),
      quota: this.lastApiInfo,
    };
  }

  async _request(endpoint, params = {}) {
    if (!this.apiKey) {
      throw new Error('No CricketData API key configured');
    }
    const qs = new URLSearchParams({ apikey: this.apiKey, ...params });
    const url = `${BASE_URL}/${endpoint}?${qs.toString()}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(url, { signal: controller.signal });
      const json = await res.json();
      if (json.info) this.lastApiInfo = json.info;
      if (!res.ok || json.status !== 'success') {
        throw new Error(json.reason || `API error (${res.status})`);
      }
      return json;
    } finally {
      clearTimeout(timer);
    }
  }

  async fetchCurrentMatches(force = false) {
    if (!this.apiKey) return [];
    const now = Date.now();
    if (!force && this.cachedMatches.length > 0 && now - this.lastMatchesFetchAt < 15000) {
      return this.cachedMatches;
    }

    const json = await this._request('currentMatches', { offset: '0' });
    let rawList = Array.isArray(json.data) ? json.data : [];

    // Fetch second page if first page is full (25 items) so international matches aren't missed
    if (rawList.length >= 25) {
      try {
        const page2 = await this._request('currentMatches', { offset: '25' });
        if (Array.isArray(page2.data)) {
          rawList = [...rawList, ...page2.data];
        }
      } catch {
        // Keep page 1 if page 2 fails or hits quota
      }
    }

    const normalized = rawList.map(normalizeRawMatch).sort((a, b) => {
      const aLive = a.matchStarted && !a.matchEnded ? 2 : a.matchStarted ? 1 : 0;
      const bLive = b.matchStarted && !b.matchEnded ? 2 : b.matchStarted ? 1 : 0;
      return bLive - aLive;
    });

    this.cachedMatches = normalized;
    this.lastMatchesFetchAt = now;
    return normalized;
  }

  async fetchMatchDetail(matchId) {
    try {
      const json = await this._request('match_info', { id: matchId });
      if (json.data) {
        return normalizeRawMatch(json.data);
      }
    } catch (err) {
      // Fallback to refreshing currentMatches list if match_info fails
      const list = await this.fetchCurrentMatches(true);
      const found = list.find((m) => m.id === matchId);
      if (found) return found;
      throw err;
    }
    return null;
  }
}

function normalizeScoreEntry(s) {
  return {
    runs: Number(s?.r ?? s?.runs ?? 0),
    wickets: Number(s?.w ?? s?.wickets ?? 0),
    overs: Number(s?.o ?? s?.overs ?? 0),
    inning: String(s?.inning || 'Innings'),
  };
}

function makeShortName(name) {
  const words = String(name || 'TEA').trim().split(/\s+/);
  if (words.length >= 2) {
    return words
      .slice(0, 3)
      .map((w) => w[0])
      .join('')
      .toUpperCase();
  }
  return String(name || 'TEA')
    .slice(0, 3)
    .toUpperCase();
}

function inferMatchType(raw) {
  const explicit = String(raw.matchType || '').toLowerCase().trim();
  if (explicit) return explicit;
  const name = String(raw.name || '').toLowerCase();
  if (name.includes('test')) return 'test';
  if (name.includes('odi')) return 'odi';
  if (name.includes('t20')) return 't20';
  return 't20';
}

function normalizeRawMatch(raw) {
  const teams = Array.isArray(raw.teams) ? raw.teams : ['Team A', 'Team B'];
  const teamInfo = Array.isArray(raw.teamInfo) ? raw.teamInfo : [];
  const scores = Array.isArray(raw.score) ? raw.score.map(normalizeScoreEntry) : [];

  const findInfo = (teamName, idx) =>
    teamInfo.find((t) => t.name === teamName) || teamInfo[idx] || {};

  const t0 = findInfo(teams[0], 0);
  const t1 = findInfo(teams[1], 1);

  return {
    id: String(raw.id),
    source: 'live-api',
    name: raw.name || `${teams[0]} vs ${teams[1]}`,
    matchType: inferMatchType(raw),
    status: raw.status || 'Live',
    venue: raw.venue || 'International Stadium',
    dateTimeGMT: raw.dateTimeGMT || '',
    matchStarted: Boolean(raw.matchStarted),
    matchEnded: Boolean(raw.matchEnded),
    teamAInfo: {
      name: teams[0] || t0.name || 'Team A',
      short: t0.shortname || makeShortName(teams[0]),
      img: t0.img || '',
    },
    teamBInfo: {
      name: teams[1] || t1.name || 'Team B',
      short: t1.shortname || makeShortName(teams[1]),
      img: t1.img || '',
    },
    scores,
  };
}

function oversToBalls(oversFloat) {
  const str = String(oversFloat || 0);
  const [ovPart, ballPart] = str.split('.');
  const completed = parseInt(ovPart || '0', 10) || 0;
  const balls = parseInt((ballPart || '0')[0] || '0', 10) || 0;
  return completed * 6 + Math.min(5, balls);
}

function computeTestWinProb(match, currentInningIdx) {
  // Heuristic Test win-share (Team A vs Team B normalized to 100% head-to-head edge)
  const scores = match.scores;
  const teamAName = match.teamAInfo.name.toLowerCase();

  let teamATotal = 0;
  let teamBTotal = 0;
  let currentBatting = 'A';
  let currentWickets = 0;

  scores.forEach((sc, idx) => {
    const isA = sc.inning.toLowerCase().includes(teamAName);
    if (isA) teamATotal += sc.runs;
    else teamBTotal += sc.runs;
    if (idx === scores.length - 1) {
      currentBatting = isA ? 'A' : 'B';
      currentWickets = sc.wickets;
    }
  });

  const leadA = teamATotal - teamBTotal;
  const wicketsInHand = Math.max(0, 10 - currentWickets);
  // Adjust lead by remaining batting resources of current batting side
  const effectiveLeadA =
    currentBatting === 'A'
      ? leadA + wicketsInHand * 16
      : leadA - wicketsInHand * 16;

  const probA = 100 / (1 + Math.exp(-effectiveLeadA / 115));
  const clampedA = Number(Math.max(4, Math.min(96, probA)).toFixed(1));
  return {
    probA: clampedA,
    probB: Number((100 - clampedA).toFixed(1)),
    currentBatting,
    leadA,
    currentInningNum: currentInningIdx + 1,
  };
}

module.exports = {
  LiveApiClient,
  oversToBalls,
  computeTestWinProb,
};
