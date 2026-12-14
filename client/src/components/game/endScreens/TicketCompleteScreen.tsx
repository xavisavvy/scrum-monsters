import { useGameState } from '@/lib/stores/useGameState';
import { RetroCard } from '@/components/ui/retro-card';
import { EndScreenShell, type EndScreenSlotProps } from './EndScreenShell';
import { TicketResultRow } from './TicketResultRow';
import { asTicketList } from './formatResults';

/** next_level screen: "Objective Complete!" (D-01). Mode-neutral; Battle supplies slots (D-03). */
export function TicketCompleteScreen(props: EndScreenSlotProps) {
  const { currentLobby } = useGameState();
  if (!currentLobby) return null;

  const completed = asTicketList(currentLobby.completedTickets);
  const lastCompleted = completed[completed.length - 1] ?? null;
  const current = currentLobby.currentTicket;
  // The server already points currentTicket at the NEXT ticket during next_level.
  const upNext = current && !completed.some((t) => t.id === current.id) ? current : null;

  return (
    <EndScreenShell
      title="Objective Complete!"
      testId="ticket-complete-screen"
      actions={<></>}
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
    </EndScreenShell>
  );
}
