import type { APIRoute } from 'astro';
import { buildSnapshot, subscribeLeaderboard, type LeaderboardSnapshot } from '../../lib/vote-store';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  const encoder = new TextEncoder();
  let cleanup: (() => void) | undefined;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const sendEvent = (event: string, data: LeaderboardSnapshot) => {
        try {
          const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
          controller.enqueue(encoder.encode(payload));
        } catch {
          // Stream closed
        }
      };

      // Send initial snapshot immediately
      sendEvent('snapshot', buildSnapshot());

      const unsubscribe = subscribeLeaderboard((snapshot) => {
        sendEvent('update', snapshot);
      });

      const keepalive = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(': keepalive\n\n'));
        } catch {
          // Stream closed
        }
      }, 25_000);

      cleanup = () => {
        clearInterval(keepalive);
        unsubscribe();
      };

      request.signal.addEventListener('abort', () => {
        cleanup?.();
        try {
          controller.close();
        } catch {
          // Already closed
        }
      });
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
};
