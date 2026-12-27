import { useCallback, useEffect, useRef, useState } from 'react';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useCanPerform } from '@/lib/permissions';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { useViewport } from '@/lib/hooks/useViewport';
import { RetroCard } from '@/components/ui/retro-card';
import { RetroButton } from '@/components/ui/retro-button';
import { AbandonQuestModal } from '../AbandonQuestModal';
import { ResultsMenu } from '../phone/ResultsMenu';
import { END_SESSION_MODAL } from '../gameModeCopy';
import { EndScreenShell, type EndScreenSlotProps } from './EndScreenShell';
import { TicketResultRow } from './TicketResultRow';
import { asTicketList, formatTicketResult } from './formatResults';
import { useCopyFeedback, COPY_FAILED_MESSAGE } from './useCopyFeedback';

/**
 * How long Next Ticket stays disabled after a click (WR-04). A successful
 * advance changes the phase and unmounts this screen well before then; if
 * the server rejects it instead, the host can try again.
 */
export const NEXT_TICKET_RETRY_MS = 4000;

/** next_level screen: "Objective Complete!" (D-01). Mode-neutral; Battle supplies slots (D-03). */
export function TicketCompleteScreen(props: EndScreenSlotProps & { abandonLabel?: string }) {
  const { currentLobby, currentPlayer } = useGameState();
  const canRunRound = useCanPerform('run_round');
  const { emit } = useWebSocket();
  const { viewportHeight } = useViewport();
  const { copied, failed, copy } = useCopyFeedback();
  const [showAbandonModal, setShowAbandonModal] = useState(false);
  const abandonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const isMobile = useIsMobile();
  // WR-04: one proceed_next_level per click burst. A second emit reaches the
  // server after the phase moved to battle and comes back as a game_error
  // toast on the host's battle screen. The ref blocks a same-tick double
  // click; the state disables the button.
  const [advancing, setAdvancing] = useState(false);
  const advancingRef = useRef(false);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    },
    []
  );
  const proceed = useCallback(() => {
    if (advancingRef.current) return;
    advancingRef.current = true;
    setAdvancing(true);
    emit('proceed_next_level');
    retryTimerRef.current = setTimeout(() => {
      advancingRef.current = false;
      setAdvancing(false);
    }, NEXT_TICKET_RETRY_MS);
  }, [emit]);
  if (!currentLobby) return null;

  const completed = asTicketList(currentLobby.completedTickets);
  const lastCompleted = completed[completed.length - 1] ?? null;
  // Mirror the server's findNextLevelTicket: the first uncompleted ticket. The client's
  // currentTicket is not updated on session:phase_changed, so it still points at the
  // ticket just closed during next_level and cannot be used here.
  const upNext =
    (currentLobby.tickets ?? []).find((t) => !completed.some((c) => c.id === t.id)) ?? null;

  // Derived every render so a host transfer shows the buttons immediately.
  const isHost = canRunRound;
  const size = viewportHeight < 500 ? 'sm' : 'md';

  const actions = isHost ? (
    <>
      <RetroButton variant="primary" size={size} disabled={advancing} onClick={proceed}>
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
        {props.abandonLabel ?? 'Abandon Quest'}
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

  const phoneAction = isHost ? (
    <RetroButton
      variant="primary"
      className="phone-primary h-11 w-full"
      disabled={advancing}
      onClick={proceed}
    >
      Next Ticket
    </RetroButton>
  ) : (
    <p className="text-xs text-gray-300">Waiting for host...</p>
  );
  const phoneMenu = (
    <ResultsMenu
      buttonRef={menuRef}
      danger={
        isHost
          ? {
              label: props.abandonLabel ? 'End Session' : 'Abandon Quest',
              onSelect: () => setShowAbandonModal(true),
            }
          : undefined
      }
    />
  );

  return (
    <EndScreenShell
      title="Objective Complete!"
      testId="ticket-complete-screen"
      actions={actions}
      phoneAction={phoneAction}
      phoneMenu={phoneMenu}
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
      {isMobile && isHost && lastCompleted && (
        <div className="space-y-2 text-center">
          <RetroButton
            variant="secondary"
            size="sm"
            className="w-full"
            onClick={() => copy(formatTicketResult(lastCompleted))}
          >
            <span aria-live="polite">{copied ? '✅ Copied!' : '📋 Copy Results'}</span>
          </RetroButton>
          {failed && (
            <p role="alert" className="text-xs text-red-400">
              {COPY_FAILED_MESSAGE}
            </p>
          )}
        </div>
      )}
      {props.report}
      <AbandonQuestModal
        isOpen={showAbandonModal}
        onClose={() => {
          setShowAbandonModal(false);
          // On phones the row that opened it is gone with the menu.
          (isMobile ? menuRef : abandonRef).current?.focus();
        }}
        onConfirm={() => emit('abandon_quest')}
        {...(props.abandonLabel
          ? {
              title: END_SESSION_MODAL.title,
              body: END_SESSION_MODAL.body,
              confirmLabel: END_SESSION_MODAL.confirmLabel,
            }
          : {})}
      />
    </EndScreenShell>
  );
}
