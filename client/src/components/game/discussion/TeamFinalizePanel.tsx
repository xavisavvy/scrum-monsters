import { useState } from 'react';
import { RetroButton } from '@/components/ui/retro-button';
import { isValidEstimationScore, type EstimationSettings } from '@shared/gameEvents';
import { getScoringOptions, getScoreDisplayText, toSubmittedScore } from '@/lib/estimationScale';
import {
  CONSENSUS_TEAMS,
  getPickKind,
  missingPicks,
  resolveTeamValues,
  sumTeamValues,
  type ConsensusTeam,
  type TeamPicks,
  type TeamStatuses,
} from '@shared/teamConsensus';

interface TeamFinalizePanelProps {
  statuses: TeamStatuses;
  estimationSettings?: EstimationSettings;
  onFinalize: (picks: TeamPicks) => void;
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
export function TeamFinalizePanel({ statuses, estimationSettings, onFinalize }: TeamFinalizePanelProps) {
  const [picks, setPicks] = useState<TeamPicks>({});

  const kinds = {
    developers: getPickKind(statuses, 'developers'),
    qa: getPickKind(statuses, 'qa'),
  };
  if (!CONSENSUS_TEAMS.some((t) => kinds[t] === 'voted' || kinds[t] === 'deck')) return null;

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
  const ready = missingPicks(statuses, validPicks).length === 0;
  const terms = CONSENSUS_TEAMS.filter((t) => kinds[t] !== 'none')
    .map((t) => values[t])
    .filter((v): v is number => v !== undefined);
  const total = sumTeamValues(values);
  const label = !ready
    ? 'Pick a value for each team'
    : terms.length >= 2
      ? `Finalize ticket: ${terms.join(' + ')} = ${total}`
      : `Finalize ticket: ${terms[0]}`;

  const toggle = (team: ConsensusTeam, value: number) =>
    setPicks((prev) => ({ ...prev, [team]: prev[team] === value ? undefined : value }));

  const handleFinalize = () => {
    const out: TeamPicks = {};
    for (const team of CONSENSUS_TEAMS) {
      if ((kinds[team] === 'voted' || kinds[team] === 'deck') && validPicks[team] !== undefined) {
        out[team] = validPicks[team];
      }
    }
    onFinalize(out);
  };

  const pickButton = (team: ConsensusTeam, text: string, value: number) => {
    const selected = validPicks[team] === value;
    return (
      <button
        key={`${text}-${value}`}
        type="button"
        aria-pressed={selected}
        onClick={() => toggle(team, value)}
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
        Pick a value for each team that hasn&apos;t agreed. Agreed teams keep their value.
      </p>
      {CONSENSUS_TEAMS.filter((t) => kinds[t] !== 'none').map((team) => {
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
                  {statuses[team].votedValues.map((v) => pickButton(team, String(v), v))}
                </div>
              </>
            )}
            {kind === 'deck' && (
              <>
                <div className="text-xs text-gray-400">
                  {statuses[team].status === 'unsure'
                    ? 'Everyone voted ?. Pick any value:'
                    : 'Nobody voted. Pick any value:'}
                </div>
                <div className="flex gap-2 flex-wrap">
                  {deck.map((d) => pickButton(team, d.label, d.estimate))}
                </div>
              </>
            )}
          </div>
        );
      })}
      <div className="text-center">
        <RetroButton
          variant="primary"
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
