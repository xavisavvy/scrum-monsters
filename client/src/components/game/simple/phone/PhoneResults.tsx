import { useRef, type ComponentRef, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { RetroButton } from '@/components/ui/retro-button';
import { useGameState } from '@/lib/stores/useGameState';
import { ignoreTapsBriefly } from '@/lib/utils/ignoreTaps';
import { describeTeamResult, voteLabel } from '@shared/nearestCard';
import { CONSENSUS_TEAMS, getPickKind, type ConsensusTeam } from '@shared/teamConsensus';
import { useFinalizePicks, type DeckCard } from '../table/finalizePicksStore';
import type { SimpleRound } from '../useSimpleRound';
import './phone-controls.css';

const TEAM_NAME: Record<ConsensusTeam, string> = { developers: 'Developers', qa: 'QA' };

/** The host's choice of one number: `Use 8` or any card of the deck. */
function NumberChoice({
  name,
  nearest,
  picked,
  round,
  onPick,
}: {
  name: string;
  nearest?: { points: number; label: string };
  picked: number | undefined;
  round: SimpleRound;
  onPick: (value: number | null) => void;
}) {
  const select = useRef<ComponentRef<'select'>>(null);
  const set = picked !== undefined;
  const wide = !set && !nearest;

  return (
    <div className="psc-choice">
      {!wide && (
        <RetroButton
          variant="secondary"
          size="sm"
          className={`psc-btn psc-grow phone-focus${set ? ' psc-picked' : ''}`}
          data-testid="use-nearest"
          aria-pressed={set}
          onClick={() => {
            if (!set) {
              onPick(nearest!.points);
              return;
            }
            onPick(null);
            if (nearest) return;
            // This button goes away and the list takes its place.
            ignoreTapsBriefly();
            select.current?.focus({ preventScroll: true });
          }}
        >
          {set ? (
            <span className="flex items-center justify-center gap-1">
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              {voteLabel(picked, round.settings)}
            </span>
          ) : (
            `Use ${nearest!.label}`
          )}
        </RetroButton>
      )}
      <span className={`psc-select${wide ? ' psc-select-wide' : ''}`}>
        {wide && <span aria-hidden="true">Pick one</span>}
        <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
        {/* Holds only a real pick: with the nearest number in it, choosing that one would fire no change. */}
        <select
          ref={select}
          data-testid="pick-number"
          aria-label={`${name}, choose a number`}
          value={picked ?? ''}
          onChange={(e) => onPick(e.target.value === '' ? null : Number(e.target.value))}
        >
          <option value="">Pick one</option>
          {round.deck.map((card: DeckCard) => (
            <option key={card.label} value={card.estimate}>
              {/* "M (5pt)": the size is enough here. */}
              {card.label.replace(/ \(.*\)$/, '')}
            </option>
          ))}
        </select>
      </span>
    </div>
  );
}

function Box({
  title,
  testId,
  agreed = false,
  children,
}: {
  title: string;
  testId: string;
  agreed?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={title}
      className="psc-box"
      data-testid={testId}
      data-agreed={agreed || undefined}
    >
      <p className="psc-box-title">{title}</p>
      {children}
    </div>
  );
}

function TeamBox({ team, round }: { team: ConsensusTeam; round: SimpleRound }) {
  const players = useGameState((s) => s.currentLobby?.players);
  const setPick = useFinalizePicks((s) => s.setPick);
  const clearPick = useFinalizePicks((s) => s.clearPick);

  const { statuses, settings, ticketId } = round;
  // Every vote, not votedValues: that one is de-duplicated and skews the nearest card.
  const votes = (players ?? []).filter((p) => p.team === team).map((p) => p.currentScore);
  const result = describeTeamResult(statuses[team], votes, settings);
  const kind = getPickKind(statuses, team);
  const agreed = result.kind === 'consensus';

  let word = 'No estimate';
  if (statuses[team].status === 'skipped') word = 'No votes';
  else if (agreed) word = 'Agreed';
  else if (result.kind === 'nearest') word = 'Nearest';

  return (
    <Box title={TEAM_NAME[team]} testId={`team-result-${team}`} agreed={agreed}>
      <p className="psc-box-result">
        <span>{word}</span>
        {result.kind !== 'none' && <> <b>{result.label}</b></>}
      </p>
      {round.canRunRound && ticketId && (kind === 'voted' || kind === 'deck') && (
        <NumberChoice
          name={TEAM_NAME[team]}
          nearest={result.kind === 'nearest' ? result : undefined}
          picked={round.validPicks[team]}
          round={round}
          onPick={(value) =>
            value === null ? clearPick(ticketId, team) : setPick(ticketId, team, value)
          }
        />
      )}
    </Box>
  );
}

/** One box per team with its result and, for the host, the choice of number. */
export function PhoneResults({
  round,
  lowest,
  ticketValue,
  onTicketValue,
}: {
  round: SimpleRound;
  lowest: boolean;
  ticketValue: number | null;
  onTicketValue: (value: number | null) => void;
}) {
  // Votes are public in discussion only.
  if (round.phase !== 'discussion') return <></>;

  return (
    <div
      className="psc-row psc-results"
      data-host={round.canRunRound || undefined}
      data-lowest={lowest || undefined}
    >
      {round.ticketPick ? (
        <Box title="Ticket" testId="ticket-result">
          <p className="psc-box-result">No team is taking part</p>
          {round.canRunRound && (
            <NumberChoice
              name="Ticket"
              picked={ticketValue ?? undefined}
              round={round}
              onPick={onTicketValue}
            />
          )}
        </Box>
      ) : (
        CONSENSUS_TEAMS.filter((team) => round.statuses[team].status !== 'absent').map((team) => (
          <TeamBox key={team} team={team} round={round} />
        ))
      )}
    </div>
  );
}
