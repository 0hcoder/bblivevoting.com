import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { LeaderboardEntry, LeaderboardSnapshot } from '../lib/vote-store';

interface Props {
  initialSnapshot: LeaderboardSnapshot;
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
          appearance?: 'always' | 'execute' | 'interaction-only';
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

function formatCooldownRemaining(nextVoteAtIso: string | null): string {
  if (!nextVoteAtIso) return '';
  const diffMs = Math.max(0, new Date(nextVoteAtIso).getTime() - Date.now());
  const totalMins = Math.ceil(diffMs / 60_000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours <= 0 && mins <= 0) return 'now';
  if (hours === 0) return `${mins}m`;
  return `${hours}h ${mins}m`;
}

function getRankTheme(rank: number) {
  if (rank === 1) {
    return {
      rankBadge:
        'border-[#d4af37]/50 bg-[#d4af37]/15 text-[#8a6a0a] dark:border-[#f5d061]/45 dark:bg-[#f5d061]/15 dark:text-[#f5d061]',
      frameFilter: '',
      bar: 'bg-[#d4af37] dark:bg-[#f5d061]',
      rowBg: 'bg-[#d4af37]/[0.04] dark:bg-[#f5d061]/[0.04]',
    };
  }
  if (rank === 2) {
    return {
      rankBadge:
        'border-[#94a3b8]/55 bg-[#94a3b8]/15 text-[#475569] dark:border-[#cbd5e1]/40 dark:bg-[#cbd5e1]/12 dark:text-[#e2e8f0]',
      frameFilter: 'grayscale brightness-125 contrast-110',
      bar: 'bg-[#64748b] dark:bg-[#cbd5e1]',
      rowBg: 'bg-[#94a3b8]/[0.03] dark:bg-[#cbd5e1]/[0.025]',
    };
  }
  if (rank === 3) {
    return {
      rankBadge:
        'border-[#cd7f32]/50 bg-[#cd7f32]/15 text-[#8c4e14] dark:border-[#e29d5c]/45 dark:bg-[#e29d5c]/14 dark:text-[#e29d5c]',
      frameFilter: '-hue-rotate-15 saturate-150 brightness-85',
      bar: 'bg-[#cd7f32] dark:bg-[#e29d5c]',
      rowBg: 'bg-[#cd7f32]/[0.03] dark:bg-[#e29d5c]/[0.025]',
    };
  }
  return {
    rankBadge: 'border-hairline bg-canvas text-body',
    frameFilter: '',
    bar: 'bg-ink/45',
    rowBg: 'hover:bg-soft/30',
  };
}

export default function LiveLeaderboard({
  initialSnapshot,
  turnstileSiteKey,
}: Props) {
  const [snapshot, setSnapshot] = useState<LeaderboardSnapshot>(initialSnapshot);
  const [canVote, setCanVote] = useState<boolean>(true);
  const [nextVoteAt, setNextVoteAt] = useState<string | null>(null);
  const [votedForId, setVotedForId] = useState<string | null>(null);
  const [connectionState, setConnectionState] = useState<'connecting' | 'live' | 'reconnecting'>(
    'connecting'
  );
  const [votingId, setVotingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string>('');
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

    fetch(`/api/leaderboard?fp=${encodeURIComponent(fp)}`)
      .then((r) => r.json())
      .then((data) => {
        if (typeof data.canVote === 'boolean') setCanVote(data.canVote);
        if (data.nextVoteAt !== undefined) setNextVoteAt(data.nextVoteAt);
        if (data.votedForId !== undefined) setVotedForId(data.votedForId);
        if (data.entries) setSnapshot(data);
      })
      .catch(() => {});

    const es = new EventSource('/api/stream');

    es.onopen = () => setConnectionState('live');

    const handlePayload = (event: MessageEvent) => {
      try {
        const next = JSON.parse(event.data) as LeaderboardSnapshot;
        const newLeader = next.entries[0];
        if (newLeader && prevLeaderIdRef.current && newLeader.id !== prevLeaderIdRef.current) {
          setStatusMessage({
            type: 'info',
            text: `${newLeader.name} moved to #1.`,
          });
        }
        if (newLeader) prevLeaderIdRef.current = newLeader.id;
        setSnapshot(next);
        setConnectionState('live');
      } catch {
        // Ignore malformed frame
      }
    };

    es.addEventListener('snapshot', handlePayload);
    es.addEventListener('update', handlePayload);
    es.onerror = () => setConnectionState('reconnecting');

    return () => es.close();
  }, []);

  // Load silent interaction-only Turnstile only when eligible for first vote
  useEffect(() => {
    if (!canVote) return;
    let cancelled = false;

    const renderWidget = () => {
      if (cancelled || !turnstileContainerRef.current || !window.turnstile) return;
      if (turnstileWidgetIdRef.current) return;

      turnstileWidgetIdRef.current = window.turnstile.render(turnstileContainerRef.current, {
        sitekey: effectiveSiteKey,
        theme: 'auto',
        appearance: 'interaction-only',
        callback: (token: string) => setTurnstileToken(token),
        'expired-callback': () => setTurnstileToken(''),
        'error-callback': () => {
          if (isTestMode) setTurnstileToken('dev-local-fallback');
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
          if (isTestMode) setTurnstileToken('dev-local-fallback');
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
  }, [canVote, effectiveSiteKey, isTestMode]);

  // Smooth FLIP rank-change animation
  useLayoutEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const nextTops = new Map<string, number>();
    snapshot.entries.forEach((entry) => {
      const el = rowRefs.current.get(entry.id);
      if (el) nextTops.set(entry.id, el.getBoundingClientRect().top);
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
    if (votingId || !canVote) return;

    const tokenToSend = turnstileToken || (isTestMode ? 'dev-local-fallback' : '');
    if (!tokenToSend) {
      setStatusMessage({
        type: 'error',
        text: 'Human verification is still loading. Please wait a moment and try again.',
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
        if (typeof data.canVote === 'boolean') setCanVote(data.canVote);
        if (data.nextVoteAt !== undefined) setNextVoteAt(data.nextVoteAt);
        if (data.votedForId !== undefined) setVotedForId(data.votedForId);
        setStatusMessage({
          type: 'error',
          text: data.error || 'Could not submit your vote. Please try again.',
        });
      } else {
        if (data.snapshot) setSnapshot(data.snapshot);
        setCanVote(false);
        setNextVoteAt(data.nextVoteAt ?? null);
        setVotedForId(entry.id);
        setStatusMessage({
          type: 'success',
          text: `Voted for ${entry.name}. Locked for 24 hours.`,
        });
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
  const cooldownText = mounted && !canVote ? formatCooldownRemaining(nextVoteAt) : '';

  return (
    <section aria-labelledby="leaderboard-heading" className="w-full">
      <div className="rounded-[16px] border border-hairline bg-elevated shadow-[var(--shadow-whisper)] overflow-hidden">
        {/* Compact Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-canvas px-2 py-0.5 text-[11px] font-mono font-medium text-ink">
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  connectionState === 'live'
                    ? 'bg-link animate-pulse'
                    : connectionState === 'connecting'
                      ? 'bg-warning'
                      : 'bg-error'
                }`}
              />
              {connectionState === 'live'
                ? 'LIVE'
                : connectionState === 'connecting'
                  ? 'SYNC…'
                  : 'RETRY…'}
            </span>
            <h2 id="leaderboard-heading" className="text-sm sm:text-base font-semibold tracking-tight text-ink">
              Week {snapshot.week} Standings
            </h2>
          </div>

          <div className="flex items-center gap-3 text-xs font-mono text-mute tabular-nums">
            <span>
              Total:{' '}
              <strong className="text-ink font-medium">
                {numberFormatter.format(snapshot.totalVotes)}
              </strong>
            </span>
            <span aria-hidden="true" className="text-hairline">|</span>
            <span>
              {canVote ? (
                <strong className="text-ink font-medium">1 vote / 24h</strong>
              ) : (
                <strong className="text-ink font-medium">Next: {cooldownText || '24h'}</strong>
              )}
            </span>
          </div>
        </div>

        {/* Status / Cooldown Line */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-canvas/50 px-4 py-2 sm:px-5">
          <div aria-live="polite" className="text-xs">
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
            ) : !canVote ? (
              <p className="text-body">
                Vote locked for 24h. Next vote in{' '}
                <strong className="text-ink font-medium">{cooldownText || '24h'}</strong>.
              </p>
            ) : (
              <p className="text-mute">Tap Vote to support a housemate (1 vote / 24h).</p>
            )}
          </div>

          {canVote && <div ref={turnstileContainerRef} className="empty:hidden" />}
        </div>

        {/* Compact Single-Line Leaderboard Rows */}
        <div className="divide-y divide-hairline">
          {snapshot.entries.map((entry) => {
            const theme = getRankTheme(entry.rank);
            const isVotingThis = votingId === entry.id;
            const isVotedTarget = !canVote && votedForId === entry.id;
            const disabled = Boolean(votingId) || !canVote;

            return (
              <div
                key={entry.id}
                ref={(el) => {
                  if (el) rowRefs.current.set(entry.id, el);
                  else rowRefs.current.delete(entry.id);
                }}
                className={`relative px-3.5 py-3 sm:px-5 transition-colors ${theme.rowBg}`}
              >
                <div className="flex items-center justify-between gap-2.5 sm:gap-4">
                  {/* Left: Rank + PFP with Crown/Medal + Name */}
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                    <span
                      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border font-mono text-[11px] font-semibold tabular-nums ${theme.rankBadge}`}
                    >
                      #{entry.rank}
                    </span>

                    {(() => {
                      const pfp =
                        entry.rank <= 3 ? (
                          <div className="relative flex h-12 w-12 shrink-0 items-center justify-center p-1">
                            <img
                              src={entry.imageUrl}
                              alt={entry.name}
                              width={40}
                              height={40}
                              loading="eager"
                              className="h-full w-full rounded-[6px] bg-canvas object-cover"
                            />
                            <img
                              src="/images/frames/gold-frame.png"
                              alt=""
                              aria-hidden="true"
                              width={48}
                              height={48}
                              className={`pointer-events-none absolute inset-0 h-full w-full object-contain ${theme.frameFilter}`}
                            />
                          </div>
                        ) : (
                          <img
                            src={entry.imageUrl}
                            alt={entry.name}
                            width={40}
                            height={40}
                            loading="eager"
                            className="h-10 w-10 shrink-0 rounded-full border border-hairline bg-canvas object-cover"
                          />
                        );

                      return entry.instagramUrl ? (
                        <a
                          href={entry.instagramUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${entry.name} on Instagram (@${entry.instagramHandle})`}
                          title={`@${entry.instagramHandle} on Instagram`}
                          className="shrink-0 rounded-full hover:opacity-85 transition-opacity"
                        >
                          {pfp}
                        </a>
                      ) : (
                        pfp
                      );
                    })()}

                    <div className="min-w-0 flex-1">
                      <a
                        href={`/contestants/${entry.slug}`}
                        className="block truncate text-sm font-semibold tracking-tight text-ink hover:underline"
                      >
                        {entry.name}
                      </a>
                      <p className="hidden sm:block truncate text-xs text-mute">{entry.tagline}</p>
                      <p className="sm:hidden text-[11px] font-mono text-mute tabular-nums">
                        {entry.percentage.toFixed(1)}% · {numberFormatter.format(entry.votes)}
                      </p>
                    </div>
                  </div>

                  {/* Right: Stats (desktop) + Short Vote Button */}
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="hidden sm:block text-right tabular-nums">
                      <div className="text-sm font-semibold text-ink">
                        {entry.percentage.toFixed(1)}%
                      </div>
                      <div className="text-[11px] font-mono text-mute">
                        {numberFormatter.format(entry.votes)} votes
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => handleVote(entry)}
                      className={`inline-flex h-8 min-w-[68px] items-center justify-center rounded-[6px] px-2.5 text-xs font-medium transition-opacity cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                        isVotedTarget
                          ? 'border border-link bg-link/10 text-link opacity-100!'
                          : entry.rank === 1
                            ? 'bg-primary text-on-primary hover:opacity-90'
                            : 'border border-hairline bg-elevated text-ink hover:bg-soft'
                      }`}
                    >
                      {isVotingThis
                        ? '…'
                        : isVotedTarget
                          ? 'Voted'
                          : !canVote
                            ? 'Locked'
                            : 'Vote'}
                    </button>
                  </div>
                </div>

                {/* Percentage Bar */}
                <div
                  aria-hidden="true"
                  className="mt-2 h-1 w-full overflow-hidden rounded-full bg-soft"
                >
                  <div
                    className={`h-full w-full origin-left rounded-full transition-transform duration-300 ease-out ${theme.bar}`}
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
