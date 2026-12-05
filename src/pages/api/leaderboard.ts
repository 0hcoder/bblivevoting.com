import type { APIRoute } from 'astro';
import {
  buildSnapshot,
  computeVoterHash,
  DAILY_VOTE_LIMIT,
  getRemainingVotes,
} from '../../lib/vote-store';

export const prerender = false;

export const GET: APIRoute = async ({ request, clientAddress }) => {
  const url = new URL(request.url);
  const fp = url.searchParams.get('fp') || request.headers.get('x-voter-fp') || '';
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    clientAddress ||
    'unknown';

  const voterHash = computeVoterHash(ip, fp);
  const snapshot = buildSnapshot();
  const remainingVotes = getRemainingVotes(voterHash);

  return new Response(
    JSON.stringify({
      ...snapshot,
      dailyLimit: DAILY_VOTE_LIMIT,
      remainingVotes,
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
