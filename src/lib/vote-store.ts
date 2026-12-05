import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { CONTESTANTS, SEASON_INFO } from '../data/contestants';

export const DAILY_VOTE_LIMIT = 3;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 12;

export interface LeaderboardEntry {
  id: string;
  slug: string;
  name: string;
  initials: string;
  tagline: string;
  votes: number;
  percentage: number;
  rank: number;
}

export interface LeaderboardSnapshot {
  season: number;
  week: number;
  totalVotes: number;
  updatedAt: string;
  entries: LeaderboardEntry[];
}

interface PersistedState {
  week: number;
  counts: Record<string, number>;
  dailyVotes: Record<string, Record<string, number>>; // dateKey -> voterHash -> count
  updatedAt: string;
}

type Subscriber = (snapshot: LeaderboardSnapshot) => void;

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.join(DATA_DIR, 'votes.json');

// Use globalThis so Vite/Astro HMR or module reloads share the same live store & SSE subscribers
const globalForStore = globalThis as typeof globalThis & {
  __bbVoteState?: PersistedState;
  __bbVoteSubscribers?: Set<Subscriber>;
  __bbRateLimits?: Map<string, number[]>;
};

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function createInitialState(): PersistedState {
  const counts: Record<string, number> = {};
  for (const c of CONTESTANTS) {
    if (c.status === 'nominated') {
      counts[c.id] = c.initialVotes;
    }
  }
  return {
    week: SEASON_INFO.currentWeek,
    counts,
    dailyVotes: {},
    updatedAt: new Date().toISOString(),
  };
}

function loadState(): PersistedState {
  if (globalForStore.__bbVoteState) {
    return globalForStore.__bbVoteState;
  }

  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedState;
      if (parsed && parsed.counts && parsed.week === SEASON_INFO.currentWeek) {
        // Ensure all currently nominated contestants exist in counts
        for (const c of CONTESTANTS) {
          if (c.status === 'nominated' && typeof parsed.counts[c.id] !== 'number') {
            parsed.counts[c.id] = c.initialVotes;
          }
        }
        globalForStore.__bbVoteState = parsed;
        return parsed;
      }
    }
  } catch {
    // Fall back to fresh seed if file is corrupted
  }

  const fresh = createInitialState();
  globalForStore.__bbVoteState = fresh;
  persistState(fresh);
  return fresh;
}

function persistState(state: PersistedState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    // Prune older date keys so the JSON stays compact
    const today = getTodayKey();
    const prunedDaily: Record<string, Record<string, number>> = {};
    if (state.dailyVotes[today]) {
      prunedDaily[today] = state.dailyVotes[today];
    }
    const toWrite: PersistedState = {
      ...state,
      dailyVotes: prunedDaily,
    };
    fs.writeFileSync(STORE_PATH, JSON.stringify(toWrite, null, 2), 'utf-8');
  } catch {
    // Non-fatal in read-only environments; in-memory state still works
  }
}

function getSubscribers(): Set<Subscriber> {
  if (!globalForStore.__bbVoteSubscribers) {
    globalForStore.__bbVoteSubscribers = new Set<Subscriber>();
  }
  return globalForStore.__bbVoteSubscribers;
}

function getRateLimits(): Map<string, number[]> {
  if (!globalForStore.__bbRateLimits) {
    globalForStore.__bbRateLimits = new Map<string, number[]>();
  }
  return globalForStore.__bbRateLimits;
}

export function buildSnapshot(): LeaderboardSnapshot {
  const state = loadState();
  const nominated = CONTESTANTS.filter((c) => c.status === 'nominated');

  const rawEntries = nominated.map((c) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    initials: c.initials,
    tagline: c.tagline,
    votes: state.counts[c.id] ?? 0,
  }));

  rawEntries.sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name));

  const totalVotes = rawEntries.reduce((sum, e) => sum + e.votes, 0);

  const entries: LeaderboardEntry[] = rawEntries.map((e, idx) => ({
    ...e,
    rank: idx + 1,
    percentage: totalVotes > 0 ? Number(((e.votes / totalVotes) * 100).toFixed(1)) : 0,
  }));

  return {
    season: SEASON_INFO.seasonNumber,
    week: SEASON_INFO.currentWeek,
    totalVotes,
    updatedAt: state.updatedAt,
    entries,
  };
}

export function subscribeLeaderboard(cb: Subscriber): () => void {
  const subs = getSubscribers();
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
}

export function computeVoterHash(ip: string, fingerprint: string): string {
  const cleanFp = fingerprint.trim().slice(0, 128) || 'anon';
  return crypto.createHash('sha256').update(`${ip}|${cleanFp}`).digest('hex').slice(0, 24);
}

export function getRemainingVotes(voterHash: string): number {
  const state = loadState();
  const today = getTodayKey();
  const used = state.dailyVotes[today]?.[voterHash] ?? 0;
  return Math.max(0, DAILY_VOTE_LIMIT - used);
}

export function checkRateLimit(ip: string): { allowed: boolean; retryAfterSeconds?: number } {
  const limits = getRateLimits();
  const now = Date.now();
  const timestamps = (limits.get(ip) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);

  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - oldest)) / 1000));
    limits.set(ip, timestamps);
    return { allowed: false, retryAfterSeconds };
  }

  timestamps.push(now);
  limits.set(ip, timestamps);
  return { allowed: true };
}

export interface CastVoteResult {
  ok: boolean;
  status: number;
  error?: string;
  snapshot?: LeaderboardSnapshot;
  remainingVotes?: number;
}

export function castVote(contestantId: string, voterHash: string): CastVoteResult {
  const state = loadState();
  const contestant = CONTESTANTS.find((c) => c.id === contestantId);

  if (!contestant) {
    return { ok: false, status: 404, error: 'Contestant not found.' };
  }

  if (contestant.status !== 'nominated') {
    return {
      ok: false,
      status: 400,
      error: `${contestant.name} is not nominated for Week ${SEASON_INFO.currentWeek}.`,
    };
  }

  const today = getTodayKey();
  if (!state.dailyVotes[today]) {
    state.dailyVotes[today] = {};
  }

  const usedToday = state.dailyVotes[today][voterHash] ?? 0;
  if (usedToday >= DAILY_VOTE_LIMIT) {
    return {
      ok: false,
      status: 429,
      error: `Daily limit reached (${DAILY_VOTE_LIMIT} votes per day). Come back tomorrow.`,
      remainingVotes: 0,
    };
  }

  state.counts[contestantId] = (state.counts[contestantId] ?? 0) + 1;
  state.dailyVotes[today][voterHash] = usedToday + 1;
  state.updatedAt = new Date().toISOString();

  persistState(state);

  const snapshot = buildSnapshot();
  const remainingVotes = Math.max(0, DAILY_VOTE_LIMIT - state.dailyVotes[today][voterHash]);

  // Broadcast immediately to every connected SSE client
  for (const sub of getSubscribers()) {
    try {
      sub(snapshot);
    } catch {
      // Ignore closed stream errors
    }
  }

  return {
    ok: true,
    status: 200,
    snapshot,
    remainingVotes,
  };
}
