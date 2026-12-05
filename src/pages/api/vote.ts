import type { APIRoute } from 'astro';
import {
  castVote,
  checkRateLimit,
  computeVoterHash,
  DAILY_VOTE_LIMIT,
} from '../../lib/vote-store';
import { verifyTurnstileToken } from '../../lib/turnstile';

export const prerender = false;

interface VoteBody {
  contestantId?: string;
  fingerprint?: string;
  turnstileToken?: string;
}

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    clientAddress ||
    'unknown';

  const rate = checkRateLimit(ip);
  if (!rate.allowed) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: `Too many requests. Please wait ${rate.retryAfterSeconds ?? 10}s before voting again.`,
      }),
      {
        status: 429,
        headers: {
          'Content-Type': 'application/json',
          'Retry-After': String(rate.retryAfterSeconds ?? 10),
        },
      }
    );
  }

  let body: VoteBody;
  try {
    body = (await request.json()) as VoteBody;
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'Invalid JSON payload.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const contestantId = typeof body.contestantId === 'string' ? body.contestantId.trim() : '';
  const fingerprint = typeof body.fingerprint === 'string' ? body.fingerprint.trim() : '';

  if (!contestantId) {
    return new Response(JSON.stringify({ ok: false, error: 'Contestant ID is required.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const turnstile = await verifyTurnstileToken(body.turnstileToken, ip);
  if (!turnstile.ok) {
    return new Response(
      JSON.stringify({ ok: false, error: turnstile.reason ?? 'Human verification failed.' }),
      {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }

  const voterHash = computeVoterHash(ip, fingerprint);
  const result = castVote(contestantId, voterHash);

  if (!result.ok) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: result.error,
        remainingVotes: result.remainingVotes,
        dailyLimit: DAILY_VOTE_LIMIT,
      }),
      {
        status: result.status,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }

  return new Response(
    JSON.stringify({
      ok: true,
      snapshot: result.snapshot,
      remainingVotes: result.remainingVotes,
      dailyLimit: DAILY_VOTE_LIMIT,
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    }
  );
};
