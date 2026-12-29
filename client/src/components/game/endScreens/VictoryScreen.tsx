import { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { RetroCard } from '@/components/ui/retro-card';
import { RetroButton } from '@/components/ui/retro-button';
import { useGameState } from '@/lib/stores/useGameState';
import { useCanPerform } from '@/lib/permissions';
import { useAudio } from '@/lib/stores/useAudio';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useViewport } from '@/lib/hooks/useViewport';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { ResultsMenu } from '../phone/ResultsMenu';
import { EndScreenShell, type EndScreenSlotProps } from './EndScreenShell';
import { TicketResultRow } from './TicketResultRow';
import { asTicketList, formatAllResults, sumStoryPoints, sumTeamStoryPoints } from './formatResults';
import { COPY_FAILED_MESSAGE, useCopyFeedback } from './useCopyFeedback';
import { useLeaveGame } from './useLeaveGame';

/** Standalone victory screen (D-01): headline and totals first, collapsed ticket list. */
export function VictoryScreen(props: EndScreenSlotProps) {
  const currentLobby = useGameState((s) => s.currentLobby);
  const currentPlayer = useGameState((s) => s.currentPlayer);
  const canEndGame = useCanPerform('end_game');
  const { playSuccess } = useAudio();
  const { emit } = useWebSocket();
  const { viewportHeight } = useViewport();
  const { copied, failed, copy } = useCopyFeedback();
  const { leave, leaving } = useLeaveGame();
  const reduced = useReducedMotion() ?? false;
  const isMobile = useIsMobile();
  const listId = useId();
  const [expanded, setExpanded] = useState(false);

  // D-12: play the success sound once per mount, even if the function identity changes.
  const playedRef = useRef(false);
  useEffect(() => {
    if (playedRef.current) return;
    playedRef.current = true;
    playSuccess();
  }, [playSuccess]);

  if (!currentLobby) return null;

  const completed = asTicketList(currentLobby.completedTickets);
  // D-15: hide a team's tile when it was absent from every ticket (undefined counts as present).
  const showTeam = (team: 'developers' | 'qa') =>
    completed.length === 0 || completed.some((t) => t.teamBreakdown?.[team]?.present !== false);
  const showDev = showTeam('developers');
  const showQa = showTeam('qa');
  const total = sumStoryPoints(completed);
  const devTotal = sumTeamStoryPoints(completed, 'developers');
  const qaTotal = sumTeamStoryPoints(completed, 'qa');
  const isHost = canEndGame;
  const size = viewportHeight < 500 ? 'sm' : 'md';

  const actions = isHost ? (
    <>
      <RetroButton variant="primary" size={size} onClick={() => emit('return_to_lobby')}>
        Back to Lobby
      </RetroButton>
      {completed.length > 0 && (
        <span aria-live="polite">
          <RetroButton variant="secondary" size={size} onClick={() => copy(formatAllResults(completed))}>
            {copied ? '✅ Copied!' : '📋 Copy All Results'}
          </RetroButton>
        </span>
      )}
      {failed && (
        <p role="alert" className="w-full text-center text-xs text-red-400">
          {COPY_FAILED_MESSAGE}
        </p>
      )}
    </>
  ) : (
    <RetroButton variant="secondary" size={size} onClick={leave} disabled={leaving}>
      Leave Game
    </RetroButton>
  );

  const phoneAction = isHost ? (
    <RetroButton variant="primary" className="phone-primary h-11 w-full" onClick={() => emit('return_to_lobby')}>
      Back to Lobby
    </RetroButton>
  ) : (
    <RetroButton variant="primary" className="phone-primary h-11 w-full" onClick={leave} disabled={leaving}>
      Leave Game
    </RetroButton>
  );

  return (
    <EndScreenShell
      title="Victory!"
      testId="victory-screen"
      actions={actions}
      phoneAction={phoneAction}
      phoneMenu={<ResultsMenu />}
    >
      <RetroCard title="Victory!">
        <div className="text-center space-y-4">
          {props.art}
          <h2 className="text-2xl font-bold retro-text-glow">All Objectives Complete!</h2>
          {props.headline}
          {props.subhead}
          <p className="text-xs text-gray-400">
            Total Objectives: {currentLobby.tickets.length} • Total Story Points: {total}
          </p>
          <div className={`grid ${showDev && showQa ? 'grid-cols-2' : 'grid-cols-1'} gap-4`}>
            {showDev && (
            <div className="bg-blue-900/30 rounded-lg border border-blue-500/30 p-3">
              <div className="text-xs font-bold text-blue-400">👨‍💻 Developers</div>
              <div className="text-2xl font-bold text-blue-300">{devTotal}</div>
              <div className="text-xs text-gray-400">Story Points</div>
            </div>)}
            {showQa && (
            <div className="bg-green-900/30 rounded-lg border border-green-500/30 p-3">
              <div className="text-xs font-bold text-green-400">🧪 QA Engineers</div>
              <div className="text-2xl font-bold text-green-300">{qaTotal}</div>
              <div className="text-xs text-gray-400">Story Points</div>
            </div>
            )}
          </div>
        </div>
      </RetroCard>

      {props.report}

      {completed.length === 0 ? (
        <div className="text-center space-y-2">
          <p className="text-xl font-bold">No tickets completed</p>
          <p className="text-sm text-gray-400">
            The session ended before any ticket was estimated. Head back to the lobby to start a new one.
          </p>
        </div>
      ) : (
        <>
          {isMobile && isHost && (
            <div className="space-y-2 text-center">
              <RetroButton
                variant="secondary"
                size="sm"
                className="w-full"
                onClick={() => copy(formatAllResults(completed))}
              >
                <span aria-live="polite">{copied ? '✅ Copied!' : '📋 Copy All Results'}</span>
              </RetroButton>
              {failed && (
                <p role="alert" className="text-xs text-red-400">
                  {COPY_FAILED_MESSAGE}
                </p>
              )}
            </div>
          )}
          <RetroButton
            variant="secondary"
            className="w-full"
            aria-expanded={expanded}
            aria-controls={listId}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? 'Hide tickets' : `Show all ${completed.length} tickets`}
          </RetroButton>
          <AnimatePresence initial={false}>
            {expanded && (
              <motion.div
                id={listId}
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: reduced ? 0 : 0.2 }}
                style={{ overflow: 'hidden' }}
              >
                <RetroCard title="Battle Summary">
                  <div className="space-y-4">
                    <div className="grid gap-3">
                      {completed.map((ticket, i) => (
                        <TicketResultRow
                          key={ticket.id}
                          ticket={ticket}
                          variant="compact"
                          index={i}
                          jiraBaseUrl={currentLobby.jiraSettings?.baseUrl}
                        />
                      ))}
                    </div>
                    <div className="border-t border-gray-600 pt-4 text-center text-xl font-bold">
                      Total Story Points Completed:
                      <span className="text-yellow-400 ml-2">{total}</span>
                    </div>
                  </div>
                </RetroCard>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
    </EndScreenShell>
  );
}
