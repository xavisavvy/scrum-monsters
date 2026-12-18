import { useRef, useState } from 'react';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useCanPerform } from '@/lib/permissions';
import { useViewport } from '@/lib/hooks/useViewport';
import { RetroButton } from '@/components/ui/retro-button';
import { AbandonQuestModal } from '../AbandonQuestModal';
import { computeTeamStatuses, allParticipatingAgreed } from '@shared/teamConsensus';

/**
 * Sticky host/co-host controls for the Simple screen (Phase 56 D-09).
 * Estimation controls only. Client gating is UX; the server re-checks permissions.
 */
export function SimpleHostBar() {
  const canRunRound = useCanPerform('run_round');
  const canEndGame = useCanPerform('end_game');
  const lobby = useGameState((s) => s.currentLobby);
  const playerId = useGameState((s) => s.currentPlayer?.id);
  const { emit, socket } = useWebSocket();
  const { viewportHeight } = useViewport();
  const [showModal, setShowModal] = useState(false);
  const endRef = useRef<HTMLButtonElement>(null);

  if (!lobby || (!canRunRound && !canEndGame)) return null;

  const phase = lobby.gamePhase;
  const size = viewportHeight < 500 ? 'sm' : 'md';
  const submitted = (lobby.players ?? []).filter(
    (p) => p.team !== 'spectators' && p.hasSubmittedScore,
  ).length;

  const published = lobby.discussionStatus;
  const statuses =
    published && lobby.currentTicket && published.ticketId === lobby.currentTicket.id
      ? published.teamStatuses
      : computeTeamStatuses([
          ...(lobby.teams?.developers ?? []),
          ...(lobby.teams?.qa ?? []),
        ]);
  const allAgreed = allParticipatingAgreed(statuses);

  const showReveal = canRunRound && phase === 'battle';
  const showFinalize = canRunRound && phase === 'discussion';
  const showEnd = canEndGame && (phase === 'battle' || phase === 'discussion');

  if (!showReveal && !showFinalize && !showEnd) return null;

  const btn = 'min-h-[44px] flex-1 sm:flex-none';

  return (
    <>
    <nav
      aria-label="Host controls"
      className="sticky bottom-0 z-30 w-full border-t-2 border-[#333366]"
      style={{
        backgroundColor: '#16213e',
        paddingTop: '8px',
        paddingBottom: 'max(8px, env(safe-area-inset-bottom))',
        paddingLeft: 'max(16px, env(safe-area-inset-left))',
        paddingRight: 'max(16px, env(safe-area-inset-right))',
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
        {showFinalize && (
          <RetroButton
            variant="primary"
            size={size}
            className={btn}
            disabled={!allAgreed}
            onClick={() => {
              if (!allAgreed || lobby.gamePhase !== 'discussion' || !playerId) return;
              socket?.emit('advancePhaseNow', { lobbyId: lobby.id, playerId });
            }}
          >
            Finalize Estimate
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
      />
    </>
  );
}
