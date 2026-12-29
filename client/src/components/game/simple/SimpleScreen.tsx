import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useGameState, selectOwnHasSubmitted } from '@/lib/stores/useGameState';
import { useCanPerform } from '@/lib/permissions';
import { useViewport } from '@/lib/hooks/useViewport';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { useQuietConnectedPill } from '@/lib/hooks/usePillBar';
import { usePhoneToastArea } from '@/lib/hooks/usePhoneToastArea';
import { MusicControls } from '@/components/ui/MusicControls';
import { ScoreSubmission } from '../ScoreSubmission';
import { TimerDisplay } from '../TimerDisplay';
import { SimpleTicketCard } from './SimpleTicketCard';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { describeTeamResult } from '@shared/nearestCard';
import { useRevealCountdown } from '@/lib/hooks/useRevealCountdown';
import { SimpleTable } from './table/SimpleTable';
import { selectTeamStatuses } from './table/finalizePicksStore';
import { SimpleHostBar } from './SimpleHostBar';
import { useThrowPrefs } from '@/lib/settings/throwPrefs';
import { hasVoted } from './table/throwEligibility';
import { useThrowStore } from './table/throwStore';

/** CSS-only tavern backdrop (no WebGL, so no second GL context on phones). */
function TavernBackdrop({ short }: { short: boolean }) {
  const stripHeight = short ? 120 : 250;
  return (
    <div className="fixed inset-0 z-0 pointer-events-none" style={{ background: '#1a1a2e' }} aria-hidden="true">
      <div
        className="absolute bottom-0 left-0 w-full"
        style={{
          height: `${stripHeight}px`,
          backgroundImage: 'url(/textures/tavern/repeat.png)',
          backgroundSize: 'contain',
          backgroundPosition: 'center bottom',
          backgroundRepeat: 'repeat-x',
          imageRendering: 'pixelated',
        }}
      />
      <div
        className="absolute bottom-0 left-1/2 -translate-x-1/2"
        style={{
          height: `${stripHeight}px`,
          width: `${Math.round(stripHeight * 1.5)}px`,
          backgroundImage: 'url(/textures/tavern/center.png)',
          backgroundSize: 'contain',
          backgroundPosition: 'center bottom',
          backgroundRepeat: 'no-repeat',
          imageRendering: 'pixelated',
        }}
      />
      <div className="absolute inset-0 bg-black/50" />
    </div>
  );
}

/** Where toasts go on a phone: under the timer and sound buttons, at any scroll. */
function PhoneToastArea() {
  const ref = useRef<HTMLDivElement>(null);
  usePhoneToastArea(ref);
  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="fixed pointer-events-none"
      style={{
        top: 'calc(var(--safe-top, 0px) + 80px)',
        left: 'var(--safe-left, 0px)',
        right: 'var(--safe-right, 0px)',
      }}
    />
  );
}

const TEAM_LABEL = { developers: 'Developers', qa: 'QA' } as const;

/**
 * What the viewer's own throw did (Phase 58, UI-SPEC Surface 11). Its own
 * component, so an announcement doesn't re-render the screen, and its own live
 * region, so it never overwrites the vote or reveal announcements.
 */
function ThrowAnnouncement() {
  const announcement = useThrowStore((s) => s.announcement);
  return (
    <p className="sr-only" aria-live="polite" data-testid="throw-announcement">
      {announcement}
    </p>
  );
}

/**
 * Simple-mode round screen (Phase 56 D-02, Phase 57 D-14/D-17). Plain DOM,
 * scrolls as a page, no combat widgets. The round table carries the vote,
 * reveal and finalize flow; the hand sits below it for voters.
 * Music is owned by GamePage so the track does not restart per phase.
 */
export function SimpleScreen() {
  useQuietConnectedPill();
  const phase = useGameState((s) => s.currentLobby?.gamePhase);
  const players = useGameState((s) => s.currentLobby?.players);
  const offlinePlayerIds = useGameState((s) => s.currentLobby?.offlinePlayerIds);
  const lobby = useGameState((s) => s.currentLobby);
  const team = useGameState((s) => s.currentPlayer?.team);
  const viewerId = useGameState((s) => s.currentPlayer?.id);
  const hintDismissed = useThrowPrefs((s) => s.hintDismissed);
  const hasSubmitted = useGameState(selectOwnHasSubmitted);
  const revealReason = useGameState((s) => s.currentLobby?.revealReason);
  const autoReveal = useGameState((s) => !!s.currentLobby?.estimationSettings?.autoReveal);
  const canRunRound = useCanPerform('run_round');
  const countdown = useRevealCountdown();
  const { viewportHeight } = useViewport();
  const reduceMotion = useReducedMotion();

  const short = viewportHeight < 500;
  const isMobile = useIsMobile();
  const isSpectator = team === 'spectators';
  const voting = phase === 'battle' || phase === 'scoring';
  const showHand = !isSpectator && (voting || phase === 'discussion');

  const voters = (players ?? []).filter((p) => p.team !== 'spectators');
  const onlineVoters = voters.filter((p) => !offlinePlayerIds?.includes(p.id));
  const votedCount = voters.filter((p) => p.hasSubmittedScore).length;
  const allVoted = onlineVoters.length > 0 && onlineVoters.every((p) => p.hasSubmittedScore);

  // The one-time throwing hint (D-04) stands in for the plain waiting line, once
  // there is someone to throw at.
  const showThrowHint =
    !hintDismissed &&
    lobby?.estimationSettings?.throwingEnabled !== false &&
    onlineVoters.some((p) => p.id !== viewerId && hasVoted(p));

  let status: string;
  if (voting) {
    if (isSpectator) status = "You're watching this round.";
    else if (countdown !== null) status = `Revealing in ${countdown}…`;
    else if (allVoted && !autoReveal) {
      status = canRunRound
        ? "Everyone has voted. Reveal when you're ready."
        : 'Everyone has voted. Waiting for the host to reveal.';
    } else if (!hasSubmitted) status = 'Pick a card to vote.';
    else {
      status = showThrowHint
        ? 'Waiting? Tap a teammate to throw something.'
        : 'Waiting for the others…';
    }
  } else {
    status =
      revealReason === 'timeout'
        ? "Time's up. Cards revealed."
        : 'Votes are in. Discuss and agree on an estimate.';
  }

  // Screen-reader announcements: counts only before the reveal (T-57-41).
  const [announcement, setAnnouncement] = useState('');
  const lastBucket = useRef(-1);
  const total = voters.length;
  useEffect(() => {
    if (!voting) {
      lastBucket.current = -1;
      return;
    }
    if (total === 0) return;
    const bucket = Math.floor((4 * votedCount) / total);
    if (bucket !== lastBucket.current || votedCount === total) {
      setAnnouncement(`${votedCount} of ${total} voted`);
      lastBucket.current = bucket;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voting, votedCount, total]);

  useEffect(() => {
    if (phase !== 'discussion' || !lobby) return;
    const statuses = selectTeamStatuses(lobby);
    const parts: string[] = [];
    for (const t of ['developers', 'qa'] as const) {
      const agreement = statuses[t];
      if (!agreement) continue;
      // Every vote, as the table's TeamHalfResult gets them: votedValues is the
      // de-duplicated set, which skews the nearest card.
      const votes = (lobby.players ?? []).filter((p) => p.team === t).map((p) => p.currentScore);
      const result = describeTeamResult(agreement, votes, lobby.estimationSettings);
      if (result.kind === 'none') continue;
      parts.push(
        `${TEAM_LABEL[t]}: ${result.kind === 'consensus' ? 'Consensus' : 'Nearest'} ${result.label}`,
      );
    }
    setAnnouncement(`Cards revealed.${parts.length ? ` ${parts.join('. ')}.` : ''}`);
    // Announce once on entering discussion.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  return (
    // On phones the page itself must be what scrolls, or the host bar cannot
    // stick: an overflow-y box around it never scrolls and holds it at the end.
    <main
      data-testid="simple-screen"
      className={`relative min-h-dvh ${isMobile ? 'overflow-x-clip' : 'overflow-y-auto'}`}
    >
      <TavernBackdrop short={short} />
      {isMobile && <PhoneToastArea />}
      <motion.div
        className={`relative z-20 max-w-3xl lg:max-w-5xl mx-auto space-y-4 pb-32 ${short ? 'p-4' : 'p-4 sm:p-6'}`}
        initial={{ opacity: reduceMotion ? 1 : 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduceMotion ? 0 : 0.25 }}
        // A sideways phone: keep the table and hand out of the notch.
        style={
          isMobile && short
            ? {
                paddingLeft: 'max(16px, var(--safe-left, 0px))',
                paddingRight: 'max(16px, var(--safe-right, 0px))',
              }
            : undefined
        }
      >
        {/* In the page flow, so neither covers the ticket card on a phone.
            The music status line is about Battle's custom boss music. */}
        <div
          className="flex items-center justify-between gap-2"
          style={{ paddingTop: 'var(--safe-top, 0px)' }}
        >
          <TimerDisplay inline />
          <div className="ml-auto">
            <MusicControls showStatus={false} />
          </div>
        </div>
        <SimpleTicketCard />
        {/* The tallest status is reserved at each width, so a change never
            moves the table or hand. */}
        <p
          aria-live="polite"
          className="text-xs text-gray-400 text-center leading-[18px] min-h-[36px] max-[359px]:min-h-[54px] min-[680px]:min-h-0"
        >
          {status}
        </p>
        {phase === 'discussion' && !isSpectator && (
          <p className="text-xs text-gray-400 text-center">
            Changed your mind? Pick a card and tap Change vote.
          </p>
        )}
        <p className="sr-only" aria-live="polite" data-testid="simple-announcement">
          {announcement}
        </p>
        <ThrowAnnouncement />
        <ErrorBoundary
          fallback={
            <p className="text-sm text-center text-gray-300">
              Something went wrong showing the table. Reload the page to rejoin the game.
            </p>
          }
        >
          <SimpleTable />
        </ErrorBoundary>
        {showHand && <ScoreSubmission variant="simple" layout="hand" />}
      </motion.div>
      <SimpleHostBar />
    </main>
  );
}
