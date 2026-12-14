import type { CompletedTicket } from '@shared/gameEvents';

/** Guard for lobby.completedTickets, which may be missing on older state. */
export function asTicketList(value: unknown): CompletedTicket[] {
  return Array.isArray(value) ? (value as CompletedTicket[]) : [];
}

/** One-line result text (D-08). Format must stay byte-identical. */
export function formatTicketResult(ticket: CompletedTicket): string {
  const devScore = ticket.teamBreakdown?.developers?.consensusScore ?? 'N/A';
  const qaScore = ticket.teamBreakdown?.qa?.consensusScore ?? 'N/A';
  const combinedValue = ticket.storyPoints;
  return `${ticket.title} - Developers voted ${devScore} QA voted ${qaScore}, with a combined sprint value of ${combinedValue}`;
}

export function sumStoryPoints(tickets: CompletedTicket[]): number {
  return tickets.reduce((sum, ticket) => sum + ticket.storyPoints, 0);
}

export function sumTeamStoryPoints(
  tickets: CompletedTicket[],
  team: 'developers' | 'qa'
): number {
  return tickets.reduce(
    (sum, ticket) =>
      ticket.teamBreakdown?.[team]?.participated
        ? sum + (ticket.teamBreakdown[team].consensusScore ?? 0)
        : sum,
    0
  );
}

/** All-results text: one line per ticket, blank line, then the total (D-08). */
export function formatAllResults(tickets: CompletedTicket[]): string {
  const lines = tickets.map(formatTicketResult).join('\n');
  return `${lines}\n\nTotal Story Points: ${sumStoryPoints(tickets)}`;
}
