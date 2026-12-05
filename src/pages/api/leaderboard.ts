import type { APIRoute } from 'astro';
import {
  buildSnapshot,
  computeVoterHash,
  getVoterStatus,
  VOTE_LIMIT_PER_24H,
} from '../../lib/vote-store';

export const prerender = false;

export const GET: APIRoute = async ({ request, clientAddress, cookies }) => {
  const url = new URL(request.url);
  const fp = url.searchParams.get('fp') || request.headers.get('x-voter-fp') || '';
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    clientAddress ||
    'unknown';

  const voterHash = computeVoterHash(ip, fp);
  const cookieRaw = cookies.get('bb_voter')?.value;
  const voterStatus = getVoterStatus(voterHash, cookieRaw);
  const snapshot = buildSnapshot();

  return new Response(
    JSON.stringify({
      ...snapshot,
      dailyLimit: VOTE_LIMIT_PER_24H,
      ...voterStatus,
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    }
  );
};
