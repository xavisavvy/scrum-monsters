import type { JiraTicket, Lobby } from '../shared/gameEvents.js';

/**
 * The ticket the next level should start: the first ticket not yet completed.
 *
 * Index arithmetic on lobby.currentTicket is wrong here:
 * EstimationManager.closeTicket, which closes every ticket, already moves
 * currentTicket to the next one.
 */
export function findNextLevelTicket(
  lobby: Pick<Lobby, 'tickets' | 'completedTickets'>,
): JiraTicket | undefined {
  const done = new Set((lobby.completedTickets ?? []).map(t => t.id));
  return (lobby.tickets ?? []).find(t => !done.has(t.id));
}
