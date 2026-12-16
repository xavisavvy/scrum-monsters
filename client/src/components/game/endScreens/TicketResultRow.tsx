import type { CompletedTicket } from '@shared/gameEvents';
import { isSafeJiraBaseUrl } from '@shared/jiraUrl';

/** Only http(s) base URLs may become links (blocks a host-set javascript: URL). */
export { isSafeJiraBaseUrl };

interface TicketTitleLinkProps {
  title: string;
  jiraBaseUrl?: string;
  linkClassName?: string;
}

export function TicketTitleLink({
  title,
  jiraBaseUrl,
  linkClassName = 'text-white hover:text-blue-300 hover:underline',
}: TicketTitleLinkProps) {
  if (isSafeJiraBaseUrl(jiraBaseUrl)) {
    return (
      <a
        href={`${jiraBaseUrl}${title}`}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClassName}
      >
        {title}
      </a>
    );
  }
  return <>{title}</>;
}

type Team = 'developers' | 'qa';

const TEAM_STYLES = {
  developers: {
    active: 'bg-blue-900/50 border border-blue-500/30',
    label: 'text-blue-400',
    value: 'text-blue-300',
    detailName: '👨‍💻 Developers',
    compactName: '👨‍💻 Dev',
  },
  qa: {
    active: 'bg-green-900/50 border border-green-500/30',
    label: 'text-green-400',
    value: 'text-green-300',
    detailName: '🧪 QA Engineers',
    compactName: '🧪 QA',
  },
} as const;

function TeamBlock({
  team,
  breakdown,
  size,
}: {
  team: Team;
  breakdown?: { participated: boolean; consensusScore?: number };
  size: 'detail' | 'compact';
}) {
  const s = TEAM_STYLES[team];
  const detail = size === 'detail';
  const pad = detail ? 'px-3 py-2' : 'px-2 py-1';
  const name = detail ? s.detailName : s.compactName;
  const valueSize = detail ? 'text-xl' : 'text-sm';

  if (breakdown?.participated) {
    return (
      <div className={`${s.active} rounded ${pad}`}>
        <div className={`text-xs font-bold ${s.label}`}>{name}</div>
        <div className={`${valueSize} font-bold ${s.value}`}>
          {breakdown.consensusScore ?? '—'}
        </div>
        {detail && <div className="text-xs text-gray-400">Story Points</div>}
      </div>
    );
  }
  return (
    <div className={`bg-gray-800/50 border border-gray-600/30 rounded ${pad}`}>
      <div className="text-xs text-gray-500">{name}</div>
      <div className={`${valueSize} text-gray-500`}>N/A</div>
    </div>
  );
}

const TEAMS: readonly Team[] = ['developers', 'qa'];
const SHORT_NAME: Record<Team, string> = { developers: 'Dev', qa: 'QA' };

/** Teams to show for a ticket. present === false hides a team (D-15); undefined counts as present. */
function visibleTeams(ticket: CompletedTicket): Team[] {
  return TEAMS.filter((team) => ticket.teamBreakdown?.[team]?.present !== false);
}

/** "Dev 5 + QA 8 = 13 Story Points" (D-11); the total is always ticket.storyPoints. */
function SumLine({ ticket, teams }: { ticket: CompletedTicket; teams: Team[] }) {
  const total = <span className="text-yellow-400 font-bold">{ticket.storyPoints}</span>;
  if (teams.length < 2) {
    return (
      <div data-testid="ticket-sum-line" className="mt-3 text-sm">
        <span className="text-gray-400">Total: </span>
        {total}
        <span className="text-gray-400"> Story Points</span>
      </div>
    );
  }
  return (
    <div data-testid="ticket-sum-line" className="mt-3 text-sm">
      {teams.map((team, i) => {
        const b = ticket.teamBreakdown?.[team];
        return (
          <span key={team}>
            {i > 0 && <span className="text-gray-400"> + </span>}
            <span className={`text-xs font-bold ${TEAM_STYLES[team].label}`}>{SHORT_NAME[team]}</span>{' '}
            {b?.participated ? (
              <span className={TEAM_STYLES[team].value}>{b.consensusScore ?? '—'}</span>
            ) : (
              <span className="text-gray-500">N/A</span>
            )}
          </span>
        );
      })}
      <span className="text-gray-400"> = </span>
      {total}
      <span className="text-gray-400"> Story Points</span>
    </div>
  );
}

interface TicketResultRowProps {
  ticket: CompletedTicket;
  variant: 'detail' | 'compact';
  index?: number;
  jiraBaseUrl?: string;
}

export function TicketResultRow({ ticket, variant, index = 0, jiraBaseUrl }: TicketResultRowProps) {
  const teams = visibleTeams(ticket);

  if (variant === 'detail') {
    return (
      <div
        data-testid="ticket-result-row"
        data-variant="detail"
        className="bg-gray-800 border border-gray-600 rounded p-4"
      >
        <div className="text-xl font-bold text-yellow-400 break-words">
          <TicketTitleLink
            title={ticket.title}
            jiraBaseUrl={jiraBaseUrl}
            linkClassName="text-yellow-400 hover:text-yellow-300 hover:underline"
          />
        </div>
        <div className="text-sm text-gray-400 break-words">{ticket.description}</div>
        {teams.length > 0 && (
          <div className="flex gap-4 justify-center mt-3">
            {teams.map((team) => (
              <TeamBlock key={team} team={team} breakdown={ticket.teamBreakdown?.[team]} size="detail" />
            ))}
          </div>
        )}
        <SumLine ticket={ticket} teams={teams} />
      </div>
    );
  }

  return (
    <div
      data-testid="ticket-result-row"
      data-variant="compact"
      className="bg-gray-800 border border-gray-600 rounded p-4 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-center gap-4">
        <span className="text-green-400 text-xl">✅</span>
        <div>
          <div className="font-mono text-xs text-blue-400">#{index + 1}</div>
          <div className="font-bold break-words">
            <TicketTitleLink title={ticket.title} jiraBaseUrl={jiraBaseUrl} />
          </div>
          <div className="text-sm text-gray-400 break-words">{ticket.description}</div>
        </div>
      </div>
      <div className="text-left sm:text-right">
        <div className="text-xl font-bold text-yellow-400">{ticket.storyPoints}</div>
        <div className="text-xs text-gray-400">Total Story Points</div>
        {/* Every team absent (D-15): no estimates to list, so drop the label too. */}
        {teams.length > 0 && (
          <div className="mt-2 space-y-1">
            <div className="text-xs text-gray-400">Team Estimates:</div>
            <div className="flex gap-2 sm:justify-end">
              {teams.map((team) => (
                <TeamBlock key={team} team={team} breakdown={ticket.teamBreakdown?.[team]} size="compact" />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
