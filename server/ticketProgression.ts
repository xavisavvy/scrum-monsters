import type { JiraTicket, Lobby } from '../shared/gameEvents.js';

/**
 * The ticket the next level should start: the first ticket not yet completed.
 *
 * Index arithmetic on lobby.currentTicket is wrong here because the two
 * discussion-end paths disagree about it: gameState.completeConsensus (Advance
 * Now / auto-advance) already moves currentTicket to the next ticket, while the
 * host-finalize path (estimation:discussion_ended) leaves it on the ticket just
 * completed. Completed ids are the same on both paths, and duplicates in
 * completedTickets are harmless.
 */
export function findNextLevelTicket(
  lobby: Pick<Lobby, 'tickets' | 'completedTickets'>,
): JiraTicket | undefined {
  const done = new Set((lobby.completedTickets ?? []).map(t => t.id));
  return (lobby.tickets ?? []).find(t => !done.has(t.id));
}
