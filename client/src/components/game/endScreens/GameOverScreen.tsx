import { RetroCard } from '@/components/ui/retro-card';
import { RetroButton } from '@/components/ui/retro-button';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useViewport } from '@/lib/hooks/useViewport';
import { useGameState } from '@/lib/stores/useGameState';
import { useCanPerform } from '@/lib/permissions';
import { EndScreenShell, type EndScreenSlotProps } from './EndScreenShell';
import { TicketTitleLink } from './TicketResultRow';
import { ResultsMenu } from '../phone/ResultsMenu';
import { useLeaveGame } from './useLeaveGame';

/**
 * Shared, neutral game-over screen (D-05). Battle passes defeat art and text
 * through the slots; the dead estimate form is gone (D-15).
 */
export function GameOverScreen({ art, headline, subhead, report }: EndScreenSlotProps) {
  const currentLobby = useGameState((s) => s.currentLobby);
  const isHost = useCanPerform('end_game');
  const { emit } = useWebSocket();
  const { leave, leaving } = useLeaveGame();
  const { viewportHeight } = useViewport();
  const size = viewportHeight < 500 ? 'sm' : 'md';
  if (!currentLobby) return null;

  const currentTicket = currentLobby.currentTicket;
  const index = currentLobby.tickets.findIndex((t) => t.id === currentTicket?.id);

  return (
    <EndScreenShell title="Session ended" testId="game-over-screen" actions={
        isHost ? (
          <RetroButton variant="primary" size={size} onClick={() => emit('return_to_lobby')}>
            Back to Lobby
          </RetroButton>
        ) : (
          <RetroButton variant="secondary" size={size} onClick={leave} disabled={leaving}>
            Leave Game
          </RetroButton>
        )
      }
      phoneAction={
        <RetroButton
          variant="primary"
          className="phone-primary h-11 w-full"
          onClick={isHost ? () => emit('return_to_lobby') : leave}
          disabled={!isHost && leaving}
        >
          {isHost ? 'Back to Lobby' : 'Leave Game'}
        </RetroButton>
      }
      phoneMenu={<ResultsMenu />}
    >
      <RetroCard title="Session ended">
        <div className="text-center space-y-6">
          {art}
          {headline}
          {subhead}
        </div>
      </RetroCard>
      {currentTicket && (
        <RetroCard title="Current Objective">
          <div className="bg-gray-800 border border-gray-600 rounded p-4 text-left space-y-2">
            <div className="font-mono text-xs text-blue-400">
              Ticket #{index >= 0 ? index + 1 : '?'} of {currentLobby.tickets.length}
            </div>
            <div className="text-xl font-bold break-words">
              <TicketTitleLink
                title={currentTicket.title}
                jiraBaseUrl={currentLobby.jiraSettings?.baseUrl}
              />
            </div>
            <div className="text-sm text-gray-400 break-words">{currentTicket.description}</div>
          </div>
        </RetroCard>
      )}
      {report}
    </EndScreenShell>
  );
}
