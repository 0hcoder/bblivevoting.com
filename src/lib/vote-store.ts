import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { CONTESTANTS, SEASON_INFO } from '../data/contestants';

export const VOTE_LIMIT_PER_24H = 1;
export const COOLDOWN_MS = 24 * 60 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 10;

export interface LeaderboardEntry {
  id: string;
  slug: string;
  name: string;
  initials: string;
  imageUrl: string;
  tagline: string;
  instagramHandle?: string;
  instagramUrl?: string;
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

interface VoteRecord {
  count: number;
  lastVoteAt: number;
  votedForId: string;
}

interface PersistedState {
  week: number;
  counts: Record<string, number>;
  voterLocks: Record<string, VoteRecord>; // voterKey -> VoteRecord
  updatedAt: string;
}

type Subscriber = (snapshot: LeaderboardSnapshot) => void;

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.join(DATA_DIR, 'votes.json');
const SECRET_PATH = path.join(DATA_DIR, '.hmac-secret');

const globalForStore = globalThis as typeof globalThis & {
  __bbVoteState?: PersistedState;
  __bbVoteSubscribers?: Set<Subscriber>;
  __bbRateLimits?: Map<string, number[]>;
  __bbHmacSecret?: string;
};

function getHmacSecret(): string {
  if (globalForStore.__bbHmacSecret) {
    return globalForStore.__bbHmacSecret;
  }
  const envSecret =
    (import.meta.env.VOTE_HMAC_SECRET as string | undefined) || process.env.VOTE_HMAC_SECRET;
  if (envSecret && envSecret.length >= 16) {
    globalForStore.__bbHmacSecret = envSecret;
    return envSecret;
  }

  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(SECRET_PATH)) {
      const existing = fs.readFileSync(SECRET_PATH, 'utf-8').trim();
      if (existing.length >= 32) {
        globalForStore.__bbHmacSecret = existing;
        return existing;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SECRET_PATH, generated, { encoding: 'utf-8', mode: 0o600 });
    globalForStore.__bbHmacSecret = generated;
    return generated;
  } catch {
    const fallback = crypto.randomBytes(32).toString('hex');
    globalForStore.__bbHmacSecret = fallback;
    return fallback;
  }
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
    voterLocks: {},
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
        for (const c of CONTESTANTS) {
          if (c.status === 'nominated' && typeof parsed.counts[c.id] !== 'number') {
            parsed.counts[c.id] = c.initialVotes;
          }
        }
        if (!parsed.voterLocks || typeof parsed.voterLocks !== 'object') {
          parsed.voterLocks = {};
        }
        globalForStore.__bbVoteState = parsed;
        return parsed;
      }
    }
  } catch {
    // Fall back to fresh seed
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
    const now = Date.now();
    const activeLocks: Record<string, VoteRecord> = {};
    for (const [k, rec] of Object.entries(state.voterLocks)) {
      if (now - rec.lastVoteAt < COOLDOWN_MS) {
        activeLocks[k] = rec;
      }
    }
    const toWrite: PersistedState = {
      ...state,
      voterLocks: activeLocks,
    };
    // Atomic write via temp file + rename to prevent corruption under concurrent requests
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(toWrite, null, 2), 'utf-8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch {
    // Non-fatal in read-only environments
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
    imageUrl: c.imageUrl,
    tagline: c.tagline,
    instagramHandle: c.instagramHandle,
    instagramUrl: c.instagramUrl,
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
  const secret = getHmacSecret();
  return crypto
    .createHmac('sha256', secret)
    .update(`${ip}|${cleanFp}`)
    .digest('hex')
    .slice(0, 24);
}

/** Sign a voter token for HTTP-only cookie verification */
export function signVoterCookie(voterHash: string, votedForId: string, lastVoteAt: number): string {
  const payload = `${voterHash}.${votedForId}.${lastVoteAt}`;
  const sig = crypto.createHmac('sha256', getHmacSecret()).update(payload).digest('hex').slice(0, 32);
  return `${payload}.${sig}`;
}

/** Verify signed HTTP-only voter cookie */
export function verifyVoterCookie(
  cookieValue: string | undefined
): { voterHash: string; votedForId: string; lastVoteAt: number } | null {
  if (!cookieValue) return null;
  const parts = cookieValue.split('.');
  if (parts.length !== 4) return null;
  const [voterHash, votedForId, tsStr, sig] = parts;
  const lastVoteAt = Number(tsStr);
  if (!voterHash || !votedForId || !Number.isFinite(lastVoteAt) || !sig) return null;

  const expected = crypto
    .createHmac('sha256', getHmacSecret())
    .update(`${voterHash}.${votedForId}.${lastVoteAt}`)
    .digest('hex')
    .slice(0, 32);

  try {
    const a = Buffer.from(sig, 'utf-8');
    const b = Buffer.from(expected, 'utf-8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
  } catch {
    return null;
  }

  return { voterHash, votedForId, lastVoteAt };
}

export interface VoterStatus {
  canVote: boolean;
  remainingVotes: number;
  nextVoteAt: string | null;
  votedForId: string | null;
}

export function getVoterStatus(voterHash: string, cookieRaw?: string): VoterStatus {
  const state = loadState();
  const now = Date.now();

  const record = state.voterLocks[voterHash];
  if (record && now - record.lastVoteAt < COOLDOWN_MS) {
    return {
      canVote: false,
      remainingVotes: 0,
      nextVoteAt: new Date(record.lastVoteAt + COOLDOWN_MS).toISOString(),
      votedForId: record.votedForId,
    };
  }

  // Also check signed HTTP-only cookie so changing IP/localStorage doesn't bypass 24h lock
  const verifiedCookie = verifyVoterCookie(cookieRaw);
  if (verifiedCookie && now - verifiedCookie.lastVoteAt < COOLDOWN_MS) {
    return {
      canVote: false,
      remainingVotes: 0,
      nextVoteAt: new Date(verifiedCookie.lastVoteAt + COOLDOWN_MS).toISOString(),
      votedForId: verifiedCookie.votedForId,
    };
  }

  return {
    canVote: true,
    remainingVotes: VOTE_LIMIT_PER_24H,
    nextVoteAt: null,
    votedForId: null,
  };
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
  voterStatus?: VoterStatus;
  cookieValue?: string;
}

export function castVote(
  contestantId: string,
  voterHash: string,
  cookieRaw?: string
): CastVoteResult {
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

  const currentStatus = getVoterStatus(voterHash, cookieRaw);
  if (!currentStatus.canVote) {
    return {
      ok: false,
      status: 429,
      error: 'You have already voted. You can vote again after 24 hours.',
      voterStatus: currentStatus,
    };
  }

  const now = Date.now();
  state.counts[contestantId] = (state.counts[contestantId] ?? 0) + 1;
  state.voterLocks[voterHash] = {
    count: 1,
    lastVoteAt: now,
    votedForId: contestantId,
  };
  state.updatedAt = new Date().toISOString();

  persistState(state);

  const snapshot = buildSnapshot();
  const voterStatus: VoterStatus = {
    canVote: false,
    remainingVotes: 0,
    nextVoteAt: new Date(now + COOLDOWN_MS).toISOString(),
    votedForId: contestantId,
  };
  const cookieValue = signVoterCookie(voterHash, contestantId, now);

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
    voterStatus,
    cookieValue,
  };
}
