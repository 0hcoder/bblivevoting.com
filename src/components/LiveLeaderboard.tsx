import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { LeaderboardEntry, LeaderboardSnapshot } from '../lib/vote-store';

interface Props {
  initialSnapshot: LeaderboardSnapshot;
  dailyLimit: number;
  turnstileSiteKey?: string;
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: 'light' | 'dark' | 'auto';
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

const TEST_SITE_KEY = '1x00000000000000000000AA';

function getOrCreateFingerprint(): string {
  try {
    const key = 'bb-voter-fp-v1';
    const existing = localStorage.getItem(key);
    if (existing) return existing;

    const raw = [
      navigator.language || 'en',
      Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      `${screen.width}x${screen.height}`,
      crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2),
    ].join('|');

    const encoded = btoa(unescape(encodeURIComponent(raw))).slice(0, 32);
    localStorage.setItem(key, encoded);
    return encoded;
  } catch {
    return 'fallback-fp';
  }
}

export default function LiveLeaderboard({
  initialSnapshot,
  dailyLimit,
  turnstileSiteKey,
}: Props) {
  const [snapshot, setSnapshot] = useState<LeaderboardSnapshot>(initialSnapshot);
  const [remainingVotes, setRemainingVotes] = useState<number>(dailyLimit);
  const [connectionState, setConnectionState] = useState<'connecting' | 'live' | 'reconnecting'>(
    'connecting'
  );
  const [votingId, setVotingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string>('');
  const [turnstileReady, setTurnstileReady] = useState<boolean>(false);
  const [fingerprint, setFingerprint] = useState<string>('');
  const [mounted, setMounted] = useState<boolean>(false);

  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const prevTopsRef = useRef<Map<string, number>>(new Map());
  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetIdRef = useRef<string | undefined>(undefined);
  const prevLeaderIdRef = useRef<string | undefined>(initialSnapshot.entries[0]?.id);

  const effectiveSiteKey = turnstileSiteKey || TEST_SITE_KEY;
  const isTestMode = !turnstileSiteKey;

  useEffect(() => {
    setMounted(true);
    const fp = getOrCreateFingerprint();
    setFingerprint(fp);

    // Fetch user's remaining daily votes on mount
    fetch(`/api/leaderboard?fp=${encodeURIComponent(fp)}`)
      .then((r) => r.json())
      .then((data) => {
        if (typeof data.remainingVotes === 'number') {
          setRemainingVotes(data.remainingVotes);
        }
        if (data.entries) {
          setSnapshot(data);
        }
      })
      .catch(() => {});

    // Connect to Server-Sent Events stream for instant updates across all clients
    const es = new EventSource('/api/stream');

    es.onopen = () => {
      setConnectionState('live');
    };

    const handlePayload = (event: MessageEvent) => {
      try {
        const next = JSON.parse(event.data) as LeaderboardSnapshot;
        const newLeader = next.entries[0];
        if (newLeader && prevLeaderIdRef.current && newLeader.id !== prevLeaderIdRef.current) {
          setStatusMessage({
            type: 'info',
            text: `${newLeader.name} just moved to #1 on the live leaderboard.`,
          });
        }
        if (newLeader) {
          prevLeaderIdRef.current = newLeader.id;
        }
        setSnapshot(next);
        setConnectionState('live');
      } catch {
        // Ignore malformed SSE frame
      }
    };

    es.addEventListener('snapshot', handlePayload);
    es.addEventListener('update', handlePayload);

    es.onerror = () => {
      setConnectionState('reconnecting');
    };

    return () => {
      es.close();
    };
  }, []);

  // Load Cloudflare Turnstile widget
  useEffect(() => {
    let cancelled = false;

    const renderWidget = () => {
      if (cancelled || !turnstileContainerRef.current || !window.turnstile) return;
      if (turnstileWidgetIdRef.current) return;

      turnstileWidgetIdRef.current = window.turnstile.render(turnstileContainerRef.current, {
        sitekey: effectiveSiteKey,
        theme: 'auto',
        callback: (token: string) => {
          setTurnstileToken(token);
          setTurnstileReady(true);
        },
        'expired-callback': () => {
          setTurnstileToken('');
          setTurnstileReady(false);
        },
        'error-callback': () => {
          if (isTestMode) {
            setTurnstileToken('dev-local-fallback');
            setTurnstileReady(true);
          }
        },
      });
    };

    if (window.turnstile) {
      renderWidget();
    } else {
      const existingScript = document.querySelector<HTMLScriptElement>(
        'script[data-turnstile-script="true"]'
      );
      if (!existingScript) {
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.dataset.turnstileScript = 'true';
        script.onload = renderWidget;
        script.onerror = () => {
          if (isTestMode) {
            setTurnstileToken('dev-local-fallback');
            setTurnstileReady(true);
          }
        };
        document.head.appendChild(script);
      } else {
        existingScript.addEventListener('load', renderWidget);
      }
    }

    return () => {
      cancelled = true;
      if (turnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.remove(turnstileWidgetIdRef.current);
        turnstileWidgetIdRef.current = undefined;
      }
    };
  }, [effectiveSiteKey, isTestMode]);

  // Smooth FLIP rank-change animation (transform-only, honors prefers-reduced-motion)
  useLayoutEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const nextTops = new Map<string, number>();
    snapshot.entries.forEach((entry) => {
      const el = rowRefs.current.get(entry.id);
      if (el) {
        nextTops.set(entry.id, el.getBoundingClientRect().top);
      }
    });

    if (!prefersReduced && prevTopsRef.current.size > 0) {
      snapshot.entries.forEach((entry) => {
        const el = rowRefs.current.get(entry.id);
        const prevTop = prevTopsRef.current.get(entry.id);
        const nextTop = nextTops.get(entry.id);
        if (!el || prevTop === undefined || nextTop === undefined) return;

        const deltaY = prevTop - nextTop;
        if (Math.abs(deltaY) > 1) {
          el.style.transition = 'none';
          el.style.transform = `translateY(${deltaY}px)`;
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              el.style.transition = 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)';
              el.style.transform = 'translateY(0)';
            });
          });
        }
      });
    }

    prevTopsRef.current = nextTops;
  }, [snapshot.entries]);

  const handleVote = async (entry: LeaderboardEntry) => {
    if (votingId || remainingVotes <= 0) return;

    const tokenToSend = turnstileToken || (isTestMode ? 'dev-local-fallback' : '');
    if (!tokenToSend) {
      setStatusMessage({
        type: 'error',
        text: 'Please complete the human verification check below before voting.',
      });
      return;
    }

    setVotingId(entry.id);
    setStatusMessage(null);

    try {
      const res = await fetch('/api/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contestantId: entry.id,
          fingerprint: fingerprint || getOrCreateFingerprint(),
          turnstileToken: tokenToSend,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.ok) {
        setStatusMessage({
          type: 'error',
          text: data.error || 'Could not submit your vote. Please try again.',
        });
        if (typeof data.remainingVotes === 'number') {
          setRemainingVotes(data.remainingVotes);
        }
      } else {
        if (data.snapshot) {
          setSnapshot(data.snapshot);
        }
        if (typeof data.remainingVotes === 'number') {
          setRemainingVotes(data.remainingVotes);
        }
        setStatusMessage({
          type: 'success',
          text: `Vote recorded for ${entry.name}. ${data.remainingVotes} of ${dailyLimit} daily votes remaining.`,
        });

        // Reset Turnstile for next vote
        if (turnstileWidgetIdRef.current && window.turnstile) {
          setTurnstileToken('');
          setTurnstileReady(false);
          window.turnstile.reset(turnstileWidgetIdRef.current);
        }
      }
    } catch {
      setStatusMessage({
        type: 'error',
        text: 'Network error while submitting vote. Check your connection and retry.',
      });
    } finally {
      setVotingId(null);
    }
  };

  const numberFormatter = new Intl.NumberFormat('en-IN');
  const formattedUpdated = mounted
    ? new Intl.DateTimeFormat('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(new Date(snapshot.updatedAt))
    : 'Live';

  return (
    <section aria-labelledby="leaderboard-heading" className="w-full">
      <div className="rounded-[16px] border border-hairline bg-elevated shadow-[var(--shadow-whisper)] overflow-hidden">
        {/* Top Metadata Bar */}
        <div className="flex flex-col gap-3 border-b border-hairline px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-hairline bg-canvas px-2.5 py-1 text-xs font-mono font-medium text-ink">
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${
                  connectionState === 'live'
                    ? 'bg-link animate-pulse'
                    : connectionState === 'connecting'
                      ? 'bg-warning'
                      : 'bg-error'
                }`}
              />
              {connectionState === 'live'
                ? 'LIVE • SSE'
                : connectionState === 'connecting'
                  ? 'CONNECTING…'
                  : 'RECONNECTING…'}
            </span>
            <h2 id="leaderboard-heading" className="text-base font-semibold tracking-tight text-ink">
              Week {snapshot.week} Live Standings
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-mute tabular-nums">
            <span>
              Total Votes:{' '}
              <strong className="text-ink font-medium">
                {numberFormatter.format(snapshot.totalVotes)}
              </strong>
            </span>
            <span aria-hidden="true" className="text-hairline">|</span>
            <span>
              Your Quota:{' '}
              <strong className="text-ink font-medium">
                {remainingVotes}/{dailyLimit} left today
              </strong>
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-hairline">|</span>
            <span className="hidden sm:inline">Updated {formattedUpdated}</span>
          </div>
        </div>

        {/* Turnstile & Status Bar */}
        <div className="flex flex-col gap-3 border-b border-hairline bg-canvas/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-3">
            <div ref={turnstileContainerRef} className="min-h-[36px] flex items-center" />
            {!turnstileReady && isTestMode && (
              <span className="text-xs text-mute">
                Human verification ready (test mode)
              </span>
            )}
          </div>

          <div aria-live="polite" className="min-h-[20px] text-xs">
            {statusMessage ? (
              <p
                className={
                  statusMessage.type === 'error'
                    ? 'text-error font-medium'
                    : statusMessage.type === 'success'
                      ? 'text-link font-medium'
                      : 'text-ink font-medium'
                }
              >
                {statusMessage.text}
              </p>
            ) : (
              <p className="text-mute">
                Select a nominated housemate to cast your instant vote.
              </p>
            )}
          </div>
        </div>

        {/* Leaderboard Rows */}
        <div className="divide-y divide-hairline">
          {snapshot.entries.map((entry) => {
            const isLeader = entry.rank === 1;
            const isVotingThis = votingId === entry.id;
            const disabled = Boolean(votingId) || remainingVotes <= 0;

            return (
              <div
                key={entry.id}
                ref={(el) => {
                  if (el) rowRefs.current.set(entry.id, el);
                  else rowRefs.current.delete(entry.id);
                }}
                className={`relative px-4 py-4 sm:px-6 transition-colors ${
                  isLeader ? 'bg-soft/45' : 'hover:bg-soft/25'
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  {/* Left: Rank + Avatar + Name */}
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span
                      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] font-mono text-xs font-medium tabular-nums ${
                        isLeader
                          ? 'bg-primary text-on-primary'
                          : 'border border-hairline bg-canvas text-body'
                      }`}
                    >
                      #{entry.rank}
                    </span>

                    <div
                      aria-hidden="true"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-hairline bg-canvas text-xs font-mono font-medium text-ink"
                    >
                      {entry.initials}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <a
                          href={`/contestants/${entry.slug}`}
                          className="truncate text-sm sm:text-base font-semibold tracking-tight text-ink hover:underline"
                        >
                          {entry.name}
                        </a>
                        {isLeader && (
                          <span className="rounded-full border border-hairline bg-elevated px-2 py-0.5 text-[11px] font-mono font-medium text-ink">
                            Leading
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-mute">{entry.tagline}</p>
                    </div>
                  </div>

                  {/* Right: Stats + Vote Button */}
                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <div className="text-left sm:text-right tabular-nums">
                      <div className="text-sm font-semibold text-ink">
                        {entry.percentage.toFixed(1)}%
                      </div>
                      <div className="text-xs font-mono text-mute">
                        {numberFormatter.format(entry.votes)} votes
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => handleVote(entry)}
                      className={`inline-flex h-9 min-w-[92px] items-center justify-center rounded-[6px] px-3 text-sm font-medium transition-opacity cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                        isLeader
                          ? 'bg-primary text-on-primary hover:opacity-90'
                          : 'border border-hairline bg-elevated text-ink hover:bg-soft'
                      }`}
                    >
                      {isVotingThis
                        ? 'Voting…'
                        : remainingVotes <= 0
                          ? 'Limit Reached'
                          : 'Vote'}
                    </button>
                  </div>
                </div>

                {/* Percentage Bar */}
                <div
                  aria-hidden="true"
                  className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-soft"
                >
                  <div
                    className={`h-full w-full origin-left rounded-full transition-transform duration-300 ease-out ${
                      isLeader ? 'bg-primary' : 'bg-ink/55'
                    }`}
                    style={{ transform: `scaleX(${Math.max(0.02, entry.percentage / 100)})` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
