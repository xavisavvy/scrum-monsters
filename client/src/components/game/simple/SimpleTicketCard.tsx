import { useState } from 'react';
import { useGameState } from '@/lib/stores/useGameState';
import { RetroCard } from '@/components/ui/retro-card';
import { TicketTitleLink } from '../endScreens/TicketResultRow';

/**
 * Ticket card for the interim Simple screen (Phase 56 D-02).
 * The Jira link uses the codebase convention baseUrl + title: the title is the
 * Jira key and jiraSettings.baseUrl already ends in /browse/. TicketTitleLink
 * only links when the base URL passes isSafeJiraBaseUrl.
 */
export function SimpleTicketCard() {
  const currentTicket = useGameState((s) => s.currentLobby?.currentTicket);
  const tickets = useGameState((s) => s.currentLobby?.tickets);
  const completedCount = useGameState((s) => s.currentLobby?.completedTickets?.length ?? 0);
  const jiraBaseUrl = useGameState((s) => s.currentLobby?.jiraSettings?.baseUrl);
  const [expanded, setExpanded] = useState(false);

  if (!currentTicket) return null;

  const list = tickets ?? [];
  const index = list.findIndex((t) => t.id === currentTicket.id);
  const n = index >= 0 ? index + 1 : completedCount + 1;
  const description = currentTicket.description ?? '';

  return (
    <RetroCard>
      <div className="space-y-2">
        <div className="text-xs font-bold text-gray-300">
          Ticket {n} of {list.length}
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
