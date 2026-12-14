import { RetroCard } from '@/components/ui/retro-card';
import { useGameState } from '@/lib/stores/useGameState';
import { EndScreenShell, type EndScreenSlotProps } from './EndScreenShell';
import { TicketTitleLink } from './TicketResultRow';

/**
 * Shared, neutral game-over screen (D-05). Battle passes defeat art and text
 * through the slots; the dead estimate form is gone (D-15).
 */
export function GameOverScreen({ art, headline, subhead, report }: EndScreenSlotProps) {
  const currentLobby = useGameState((s) => s.currentLobby);
  if (!currentLobby) return null;

  const currentTicket = currentLobby.currentTicket;
  const index = currentLobby.tickets.findIndex((t) => t.id === currentTicket?.id);

  return (
    <EndScreenShell title="Session ended" testId="game-over-screen" actions={null}>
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
