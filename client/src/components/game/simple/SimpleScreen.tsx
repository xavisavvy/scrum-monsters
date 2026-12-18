import { useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useGameState, selectOwnHasSubmitted } from '@/lib/stores/useGameState';
import { useCanPerform } from '@/lib/permissions';
import { useViewport } from '@/lib/hooks/useViewport';
import { MusicControls } from '@/components/ui/MusicControls';
import { ScoreSubmission } from '../ScoreSubmission';
import { Discussion } from '../Discussion';
import { TimerDisplay } from '../TimerDisplay';
import { SimpleTicketCard } from './SimpleTicketCard';
import { SimpleVoterList, type SimpleVoter } from './SimpleVoterList';
import { SimpleHostBar } from './SimpleHostBar';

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

/**
 * Interim Simple-mode round screen (Phase 56 D-02). Plain DOM, scrolls as a
 * page, no combat widgets. Phase 57 replaces the middle with the round table.
 * Music is owned by GamePage so the track does not restart per phase.
 */
export function SimpleScreen() {
  const phase = useGameState((s) => s.currentLobby?.gamePhase);
  const players = useGameState((s) => s.currentLobby?.players);
  const offlinePlayerIds = useGameState((s) => s.currentLobby?.offlinePlayerIds);
  const currentPlayerId = useGameState((s) => s.currentPlayer?.id);
  const team = useGameState((s) => s.currentPlayer?.team);
  const hasSubmitted = useGameState(selectOwnHasSubmitted);
  const canRunRound = useCanPerform('run_round');
  const { viewportHeight } = useViewport();
  const reduceMotion = useReducedMotion();

  const short = viewportHeight < 500;
  const isSpectator = team === 'spectators';
  const voting = phase === 'battle' || phase === 'scoring';

  const voters = useMemo<SimpleVoter[]>(
    () =>
      (players ?? [])
        .filter((p) => p.team !== 'spectators')
        .map((p) => ({
          id: p.id,
          name: p.name,
          hasVoted: !!p.hasSubmittedScore,
          isSelf: p.id === currentPlayerId,
          isOffline: !!offlinePlayerIds?.includes(p.id),
        })),
    [players, offlinePlayerIds, currentPlayerId],
  );

  let status: string;
  if (voting) {
    status = isSpectator
      ? "You're watching this round."
      : hasSubmitted
        ? 'Waiting for the others…'
        : 'Pick a card to vote.';
  } else {
    status = 'Votes are in. Discuss and agree on an estimate.';
  }

  return (
    <main data-testid="simple-screen" className="relative min-h-dvh overflow-y-auto">
      <TavernBackdrop short={short} />
      <motion.div
        className={`relative z-20 max-w-3xl mx-auto space-y-4 pb-32 ${short ? 'p-4' : 'p-4 sm:p-6'}`}
        initial={{ opacity: reduceMotion ? 1 : 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduceMotion ? 0 : 0.25 }}
      >
        {/* In the page flow, so neither covers the ticket card on a phone.
            The music status line is about Battle's custom boss music. */}
        <div
          className="flex items-center justify-between gap-2"
          style={{ paddingTop: 'env(safe-area-inset-top)' }}
        >
          <TimerDisplay inline />
          <div className="ml-auto">
            <MusicControls showStatus={false} />
          </div>
        </div>
        <SimpleTicketCard />
        <p aria-live="polite" className="text-xs text-gray-400 text-center">
          {status}
        </p>
        {phase === 'discussion' && !canRunRound && (
          <p className="text-xs text-gray-400 text-center">Waiting for host…</p>
        )}
        {voting ? (
          <>
            {!isSpectator && <ScoreSubmission variant="simple" />}
            <SimpleVoterList voters={voters} />
          </>
        ) : (
          <Discussion hideObjectiveCard />
        )}
      </motion.div>
      <SimpleHostBar />
    </main>
  );
}
