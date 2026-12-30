import { useState } from 'react';
import { useGameState } from '@/lib/stores/useGameState';
import { RetroCard } from '@/components/ui/retro-card';
import { TicketTitleLink } from '../endScreens/TicketResultRow';

/** Which ticket this is, counted from 1, and how many there are. Null without a ticket. */
export function useTicketPosition(): { n: number; total: number } | null {
  const ticketId = useGameState((s) => s.currentLobby?.currentTicket?.id);
  const tickets = useGameState((s) => s.currentLobby?.tickets);
  const completedCount = useGameState((s) => s.currentLobby?.completedTickets?.length ?? 0);
  if (ticketId === undefined) return null;

  const list = tickets ?? [];
  const index = list.findIndex((t) => t.id === ticketId);
  return { n: index >= 0 ? index + 1 : completedCount + 1, total: list.length };
}

/**
 * Ticket card for the interim Simple screen (Phase 56 D-02).
 * The Jira link uses the codebase convention baseUrl + title: the title is the
 * Jira key and jiraSettings.baseUrl already ends in /browse/. TicketTitleLink
 * only links when the base URL passes isSafeJiraBaseUrl.
 */
export function SimpleTicketCard() {
  const currentTicket = useGameState((s) => s.currentLobby?.currentTicket);
  const position = useTicketPosition();
  const jiraBaseUrl = useGameState((s) => s.currentLobby?.jiraSettings?.baseUrl);
  const [expanded, setExpanded] = useState(false);

  if (!currentTicket || !position) return null;

  const description = currentTicket.description ?? '';

  return (
    <RetroCard>
      <div className="space-y-2">
        <div className="text-xs font-bold text-gray-300">
          Ticket {position.n} of {position.total}
        </div>
        <h1 className="text-xl font-bold text-yellow-400 break-words">
          <TicketTitleLink
            title={currentTicket.title}
            jiraBaseUrl={jiraBaseUrl}
            linkClassName="text-yellow-400 hover:text-yellow-300 hover:underline"
          />
        </h1>
        {description && (
          <>
            <p
              className={`text-sm text-gray-400 break-words ${expanded ? '' : 'line-clamp-4 sm:line-clamp-none'}`}
            >
              {description}
            </p>
            <button
              type="button"
              className="sm:hidden min-h-[44px] text-xs text-gray-300 underline"
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? 'Show less' : 'Show more'}
            </button>
          </>
        )}
      </div>
    </RetroCard>
  );
}
