import { useState } from 'react';
import { RetroButton } from '@/components/ui/retro-button';
import { isValidEstimationScore, type EstimationSettings } from '@shared/gameEvents';
import { getScoringOptions, getScoreDisplayText, toSubmittedScore } from '@/lib/estimationScale';
import {
  CONSENSUS_TEAMS,
  getPickKind,
  isFinalizeReady,
  needsTicketPick,
  resolveTeamValues,
  sumTeamValues,
  type ConsensusTeam,
  type FinalizePicks,
  type TeamPicks,
  type TeamStatuses,
} from '@shared/teamConsensus';

interface TeamFinalizePanelProps {
  statuses: TeamStatuses;
  estimationSettings?: EstimationSettings;
  onFinalize: (picks: FinalizePicks) => void;
  /** The look of the confirm button. */
  confirmVariant?: 'primary' | 'secondary';
}

const TEAM_STYLE: Record<ConsensusTeam, { name: string; label: string; surface: string }> = {
  developers: {
    name: 'Developers',
    label: 'text-blue-400',
    surface: 'bg-blue-900/30 border border-blue-500/30',
  },
  qa: {
    name: 'QA',
    label: 'text-green-400',
    surface: 'bg-green-900/30 border border-green-500/30',
  },
};

/** Host's per-team finalize rows and the single arithmetic Finalize button (D-07..D-10). */
export function TeamFinalizePanel({ statuses, estimationSettings, onFinalize, confirmVariant = 'primary' }: TeamFinalizePanelProps) {
  const [picks, setPicks] = useState<TeamPicks>({});

  const [ticketValue, setTicketValue] = useState<number | undefined>();

  const kinds = {
    developers: getPickKind(statuses, 'developers'),
    qa: getPickKind(statuses, 'qa'),
  };
  // D-16: nobody is taking part, so the host picks one value for the whole ticket.
  const ticketPick = needsTicketPick(statuses);
  if (!ticketPick && !CONSENSUS_TEAMS.some((t) => kinds[t] === 'voted' || kinds[t] === 'deck')) return null;

  const deck = getScoringOptions(estimationSettings)
    .map((option) => ({
      label: getScoreDisplayText(option, estimationSettings),
      estimate: toSubmittedScore(option, estimationSettings) as number,
    }))
    .filter(({ estimate }) => isValidEstimationScore(estimate, estimationSettings));

  // Derived each render so a pick made stale by a live re-vote never shows or sends.
  const validPicks: TeamPicks = {};
  for (const team of CONSENSUS_TEAMS) {
    const pick = picks[team];
    if (pick === undefined) continue;
    if (kinds[team] === 'voted' && statuses[team].votedValues.includes(pick)) validPicks[team] = pick;
    else if (kinds[team] === 'deck' && deck.some((d) => d.estimate === pick)) validPicks[team] = pick;
  }

  const values = resolveTeamValues(statuses, validPicks);
  const validTicketValue =
    ticketValue !== undefined && deck.some((d) => d.estimate === ticketValue) ? ticketValue : undefined;
  const ready = ticketPick
    ? isFinalizeReady(statuses, { storyPoints: validTicketValue })
    : isFinalizeReady(statuses, validPicks);
  const terms = CONSENSUS_TEAMS.filter((t) => kinds[t] !== 'none')
    .map((t) => values[t])
    .filter((v): v is number => v !== undefined);
  const total = sumTeamValues(values);
  const label = ticketPick
    ? validTicketValue === undefined
      ? 'Pick a value for the ticket'
      : `Finalize ticket: ${validTicketValue}`
    : !ready
    ? 'Pick a value for each team'
    : terms.length >= 2
      ? `Finalize ticket: ${terms.join(' + ')} = ${total}`
      : `Finalize ticket: ${terms[0]}`;

  const toggle = (team: ConsensusTeam, value: number) =>
    setPicks((prev) => ({ ...prev, [team]: prev[team] === value ? undefined : value }));

  const handleFinalize = () => {
    if (ticketPick) {
      if (validTicketValue !== undefined) onFinalize({ storyPoints: validTicketValue });
      return;
    }
    const out: TeamPicks = {};
    for (const team of CONSENSUS_TEAMS) {
      if ((kinds[team] === 'voted' || kinds[team] === 'deck') && validPicks[team] !== undefined) {
        out[team] = validPicks[team];
      }
    }
    onFinalize(out);
  };

  const pickButton = (text: string, value: number, selected: boolean, onClick: () => void) => {
    return (
      <button
        key={`${text}-${value}`}
        type="button"
        aria-pressed={selected}
        onClick={onClick}
        className={`min-h-[44px] px-4 py-2 rounded font-bold transition-colors ${
          selected
            ? 'bg-yellow-600 border-2 border-yellow-300 text-white'
            : 'bg-gray-700 hover:bg-gray-600 text-white'
        }`}
      >
        {text}
      </button>
    );
  };

  return (
    <div className="mt-4 border-t border-gray-700 pt-4 space-y-3">
      <div className="text-sm font-bold text-white text-center">Finalize this ticket</div>
      <p className="text-xs text-gray-400 text-center">
        {ticketPick
          ? 'No team is taking part in this ticket. The value you pick is recorded for the ticket; each team shows N/A.'
          : "Pick a value for each team that hasn't agreed. Agreed teams keep their value."}
      </p>
      {ticketPick && (
        <div
          data-testid="finalize-row-ticket"
          role="group"
          aria-label="Ticket value"
          className="rounded p-3 space-y-2 bg-gray-800 border border-gray-600"
        >
          <div className="text-xs font-bold text-yellow-400">Ticket</div>
          <div className="text-xs text-gray-400">Pick one value for the ticket:</div>
          <div className="flex gap-2 flex-wrap">
            {deck.map((d) =>
              pickButton(d.label, d.estimate, validTicketValue === d.estimate, () =>
                setTicketValue((prev) => (prev === d.estimate ? undefined : d.estimate)),
              ),
            )}
          </div>
        </div>
      )}
      {!ticketPick && CONSENSUS_TEAMS.filter((t) => kinds[t] !== 'none').map((team) => {
        const style = TEAM_STYLE[team];
        const kind = kinds[team];
        return (
          <div
            key={team}
            data-testid={`finalize-row-${team}`}
            role="group"
            aria-label={`${style.name} value`}
            className={`rounded p-3 space-y-2 ${style.surface}`}
          >
            <div className={`text-xs font-bold ${style.label}`}>{style.name}</div>
            {kind === 'locked' && (
              <div className="text-sm text-gray-200">Agreed: {statuses[team].value}</div>
            )}
            {kind === 'voted' && (
              <>
                <div className="text-xs text-gray-400">Pick one of this team&apos;s votes:</div>
                <div className="flex gap-2 flex-wrap">
                  {statuses[team].votedValues.map((v) => pickButton(String(v), v, validPicks[team] === v, () => toggle(team, v)))}
                </div>
              </>
            )}
            {kind === 'deck' && (
              <>
                <div className="text-xs text-gray-400">
                  Everyone voted ?. Pick any value:
                </div>
                <div className="flex gap-2 flex-wrap">
                  {deck.map((d) => pickButton(d.label, d.estimate, validPicks[team] === d.estimate, () => toggle(team, d.estimate)))}
                </div>
              </>
            )}
          </div>
        );
      })}
      <div className="text-center">
        <RetroButton
          variant={confirmVariant}
          className="min-h-[44px]"
          disabled={!ready}
          onClick={handleFinalize}
        >
          {label}
        </RetroButton>
      </div>
    </div>
  );
}
