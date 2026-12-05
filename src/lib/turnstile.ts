/**
 * Cloudflare Turnstile server-side verification.
 * Uses TURNSTILE_SECRET_KEY in production, or Cloudflare's official
 * always-pass test secret key during local development.
 */
const TEST_SECRET_KEY = '1x0000000000000000000000000000000AA';

export interface TurnstileResult {
  ok: boolean;
  reason?: string;
}

export async function verifyTurnstileToken(
  token: string | undefined,
  remoteIp: string
): Promise<TurnstileResult> {
  const configuredSecret =
    (import.meta.env.TURNSTILE_SECRET_KEY as string | undefined) ||
    process.env.TURNSTILE_SECRET_KEY;

  const isDevTestMode = !configuredSecret;
  const secret = configuredSecret || TEST_SECRET_KEY;

  if (!token || typeof token !== 'string' || token.trim().length === 0) {
    return { ok: false, reason: 'Please complete the human verification check.' };
  }

  // Allow explicit local fallback only when no production secret is configured
  if (isDevTestMode && token === 'dev-local-fallback') {
    return { ok: true };
  }

  try {
    const formData = new FormData();
    formData.append('secret', secret);
    formData.append('response', token);
    if (remoteIp && remoteIp !== 'unknown') {
      formData.append('remoteip', remoteIp);
    }

    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      return { ok: false, reason: 'Verification service unavailable. Please try again.' };
    }

    const data = (await res.json()) as { success?: boolean; 'error-codes'?: string[] };
    if (data.success) {
      return { ok: true };
    }

    return {
      ok: false,
      reason: 'Bot verification failed. Refresh the challenge and try again.',
    };
  } catch {
    // If offline in local dev with test key, don't brick local testing
    if (isDevTestMode) {
      return { ok: true };
    }
    return { ok: false, reason: 'Could not reach verification server. Please retry.' };
  }
}
