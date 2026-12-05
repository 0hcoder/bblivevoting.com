import type { APIRoute } from 'astro';
import {
  castVote,
  checkRateLimit,
  computeVoterHash,
  getVoterStatus,
  VOTE_LIMIT_PER_24H,
} from '../../lib/vote-store';
import { verifyTurnstileToken } from '../../lib/turnstile';

export const prerender = false;

interface VoteBody {
  contestantId?: string;
  fingerprint?: string;
  turnstileToken?: string;
}

const MAX_BODY_BYTES = 2048;

function jsonResponse(body: Record<string, unknown>, status: number, extraHeaders?: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
}

export const POST: APIRoute = async ({ request, clientAddress, cookies, url }) => {
  // Basic CSRF origin check when Origin header is present
  const origin = request.headers.get('origin');
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== url.host) {
        return jsonResponse({ ok: false, error: 'Invalid request origin.' }, 403);
      }
    } catch {
      return jsonResponse({ ok: false, error: 'Invalid request origin.' }, 403);
    }
  }

  const contentType = request.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return jsonResponse({ ok: false, error: 'Unsupported content type.' }, 415);
  }

  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    clientAddress ||
    'unknown';

  const rate = checkRateLimit(ip);
  if (!rate.allowed) {
    return jsonResponse(
      {
        ok: false,
        error: `Too many requests. Please wait ${rate.retryAfterSeconds ?? 10}s before retrying.`,
      },
      429,
      { 'Retry-After': String(rate.retryAfterSeconds ?? 10) }
    );
  }

  let rawText = '';
  try {
    rawText = await request.text();
  } catch {
    return jsonResponse({ ok: false, error: 'Unable to read request body.' }, 400);
  }

  if (rawText.length > MAX_BODY_BYTES) {
    return jsonResponse({ ok: false, error: 'Request payload too large.' }, 413);
  }

  let body: VoteBody;
  try {
    body = JSON.parse(rawText) as VoteBody;
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON payload.' }, 400);
  }

  const contestantId = typeof body.contestantId === 'string' ? body.contestantId.trim() : '';
  const fingerprint = typeof body.fingerprint === 'string' ? body.fingerprint.trim() : '';

  if (!contestantId || !/^[a-z0-9-]+$/.test(contestantId)) {
    return jsonResponse({ ok: false, error: 'Invalid contestant ID.' }, 400);
  }

  const voterHash = computeVoterHash(ip, fingerprint);
  const cookieRaw = cookies.get('bb_voter')?.value;

  // Block immediately if already within 24h cooldown (before even running Turnstile)
  const existingStatus = getVoterStatus(voterHash, cookieRaw);
  if (!existingStatus.canVote) {
    return jsonResponse(
      {
        ok: false,
        error: 'You have already voted. You can vote again after 24 hours.',
        dailyLimit: VOTE_LIMIT_PER_24H,
        ...existingStatus,
      },
      429
    );
  }

  // First-vote human verification via Turnstile
  const turnstile = await verifyTurnstileToken(body.turnstileToken, ip);
  if (!turnstile.ok) {
    return jsonResponse(
      { ok: false, error: turnstile.reason ?? 'Human verification failed.' },
      403
    );
  }

  const result = castVote(contestantId, voterHash, cookieRaw);

  if (!result.ok || !result.voterStatus) {
    return jsonResponse(
      {
        ok: false,
        error: result.error,
        dailyLimit: VOTE_LIMIT_PER_24H,
        ...(result.voterStatus ?? {}),
      },
      result.status
    );
  }

  if (result.cookieValue) {
    cookies.set('bb_voter', result.cookieValue, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24,
      secure: url.protocol === 'https:',
    });
  }

  return jsonResponse(
    {
      ok: true,
      snapshot: result.snapshot,
      dailyLimit: VOTE_LIMIT_PER_24H,
      ...result.voterStatus,
    },
    200
  );
};
