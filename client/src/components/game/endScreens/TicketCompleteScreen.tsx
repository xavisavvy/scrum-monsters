import { useRef, useState } from 'react';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useViewport } from '@/lib/hooks/useViewport';
import { RetroCard } from '@/components/ui/retro-card';
import { RetroButton } from '@/components/ui/retro-button';
import { AbandonQuestModal } from '../AbandonQuestModal';
import { EndScreenShell, type EndScreenSlotProps } from './EndScreenShell';
import { TicketResultRow } from './TicketResultRow';
import { asTicketList, formatTicketResult } from './formatResults';
import { useCopyFeedback, COPY_FAILED_MESSAGE } from './useCopyFeedback';

/** next_level screen: "Objective Complete!" (D-01). Mode-neutral; Battle supplies slots (D-03). */
export function TicketCompleteScreen(props: EndScreenSlotProps) {
  const { currentLobby, currentPlayer } = useGameState();
  const { emit } = useWebSocket();
  const { viewportHeight } = useViewport();
  const { copied, failed, copy } = useCopyFeedback();
  const [showAbandonModal, setShowAbandonModal] = useState(false);
  const abandonRef = useRef<HTMLButtonElement>(null);
  if (!currentLobby) return null;

  const completed = asTicketList(currentLobby.completedTickets);
  const lastCompleted = completed[completed.length - 1] ?? null;
  // Mirror the server's findNextLevelTicket: the first uncompleted ticket. The client's
  // currentTicket is not updated on session:phase_changed, so it still points at the
  // ticket just closed during next_level and cannot be used here.
  const upNext =
    (currentLobby.tickets ?? []).find((t) => !completed.some((c) => c.id === t.id)) ?? null;

  // Derived every render so a host transfer shows the buttons immediately.
  const isHost = !!currentPlayer?.isHost;
  const size = viewportHeight < 500 ? 'sm' : 'md';

  const actions = isHost ? (
    <>
      <RetroButton variant="primary" size={size} onClick={() => emit('proceed_next_level')}>
        Next Ticket
      </RetroButton>
      {lastCompleted && (
        <RetroButton
          variant="secondary"
          size={size}
          onClick={() => copy(formatTicketResult(lastCompleted))}
        >
          <span aria-live="polite">{copied ? '✅ Copied!' : '📋 Copy Results'}</span>
        </RetroButton>
      )}
      <RetroButton
        ref={abandonRef}
        variant="accent"
        size={size}
        className="sm:ml-auto"
        onClick={() => setShowAbandonModal(true)}
      >
        Abandon Quest
      </RetroButton>
      {failed && (
        <p role="alert" className="w-full text-center text-xs text-red-400">
          {COPY_FAILED_MESSAGE}
        </p>
      )}
    </>
  ) : (
    <p className="text-xs text-gray-400">Waiting for host…</p>
  );

  return (
    <EndScreenShell
      title="Objective Complete!"
      testId="ticket-complete-screen"
      actions={actions}
    >
      <RetroCard title="Objective Complete!">
        <div className="text-center space-y-4">
          {props.art}
          {props.headline}
          {props.subhead}
          {lastCompleted && (
            <TicketResultRow
              ticket={lastCompleted}
              variant="detail"
              jiraBaseUrl={currentLobby.jiraSettings?.baseUrl}
            />
          )}
          <p className="text-sm">
            Progress: {completed.length} / {currentLobby.tickets.length}
          </p>
          {upNext && (
            <p className="text-sm text-gray-400 break-words">
              <span className="font-bold">Up next:</span> {upNext.title}
            </p>
          )}
        </div>
      </RetroCard>
      {props.report}
      <AbandonQuestModal
        isOpen={showAbandonModal}
        onClose={() => {
          setShowAbandonModal(false);
          abandonRef.current?.focus();
        }}
        onConfirm={() => emit('abandon_quest')}
      />
    </EndScreenShell>
  );
}
