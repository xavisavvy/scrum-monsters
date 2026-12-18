import { useRef, useState } from 'react';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useCanPerform } from '@/lib/permissions';
import { useViewport } from '@/lib/hooks/useViewport';
import { PILL_BAR_CLASS, PILL_BAR_PADDING, usePillBar } from '@/lib/hooks/usePillBar';
import { RetroButton } from '@/components/ui/retro-button';
import { AbandonQuestModal } from '../AbandonQuestModal';
import { END_SESSION_MODAL } from '../gameModeCopy';

/**
 * Sticky host/co-host controls for the Simple screen (Phase 56 D-09).
 * Estimation controls only. Finalizing a discussion stays with Discussion's
 * own "Advance Now (Host)" button and the team finalize panel.
 * Client gating is UX; the server re-checks permissions.
 */
export function SimpleHostBar() {
  const canRunRound = useCanPerform('run_round');
  const canEndGame = useCanPerform('end_game');
  const lobby = useGameState((s) => s.currentLobby);
  const { emit } = useWebSocket();
  const { viewportHeight } = useViewport();
  const [showModal, setShowModal] = useState(false);
  const endRef = useRef<HTMLButtonElement>(null);
  const navRef = useRef<HTMLElement>(null);

  const phase = lobby?.gamePhase;
  const showReveal = !!lobby && canRunRound && phase === 'battle';
  const showEnd = !!lobby && canEndGame && (phase === 'battle' || phase === 'discussion');
  // The connection pill sits inside this bar, not over End Session.
  usePillBar(navRef, showReveal || showEnd);

  if (!lobby || (!showReveal && !showEnd)) return null;

  const size = viewportHeight < 500 ? 'sm' : 'md';
  const submitted = (lobby.players ?? []).filter(
    (p) => p.team !== 'spectators' && p.hasSubmittedScore,
  ).length;

  const btn = 'min-h-[44px] flex-1 sm:flex-none';

  return (
    <>
    <nav
      ref={navRef}
      aria-label="Host controls"
      className={`sticky bottom-0 z-30 w-full border-t-2 border-[#333366] ${PILL_BAR_CLASS}`}
      style={{
        backgroundColor: '#16213e',
        paddingTop: '8px',
        paddingBottom: 'max(8px, env(safe-area-inset-bottom))',
        ...PILL_BAR_PADDING,
      }}
    >
      <div className="max-w-3xl mx-auto flex flex-wrap justify-center gap-2">
        {showReveal && (
          <RetroButton
            variant="secondary"
            size={size}
            className={btn}
            disabled={submitted === 0}
            onClick={() => emit('force_reveal')}
          >
            Force Reveal
          </RetroButton>
        )}
        {showEnd && (
          <RetroButton
            ref={endRef}
            variant="accent"
            size={size}
            className={`${btn} sm:ml-auto`}
            onClick={() => setShowModal(true)}
          >
            End Session
          </RetroButton>
        )}
      </div>
    </nav>
      <AbandonQuestModal
        isOpen={showModal}
        onClose={() => {
          setShowModal(false);
          endRef.current?.focus();
        }}
        onConfirm={() => emit('abandon_quest')}
        title={END_SESSION_MODAL.title}
        body={END_SESSION_MODAL.body}
        confirmLabel={END_SESSION_MODAL.confirmLabel}
      />
    </>
  );
}
