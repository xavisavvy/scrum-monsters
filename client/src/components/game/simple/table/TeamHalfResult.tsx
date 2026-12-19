import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { RetroButton } from '@/components/ui/retro-button';
import type { EstimationSettings } from '@shared/gameEvents';
import { describeTeamResult, formatVoteSpread, voteLabel } from '@shared/nearestCard';
import { getPickKind, type ConsensusTeam, type TeamStatuses } from '@shared/teamConsensus';
import type { VoteValue } from '@shared/voteValue';
import { buildDeck, getValidPicks, useFinalizePicks } from './finalizePicksStore';

interface TeamHalfResultProps {
  team: ConsensusTeam;
  statuses: TeamStatuses;
  votes: ReadonlyArray<VoteValue | undefined>;
  settings?: EstimationSettings;
  canFinalize: boolean;
  ticketId: string;
}

const TEAM_NAME: Record<ConsensusTeam, string> = { developers: 'Developers', qa: 'QA' };

/** Spread plus consensus/nearest for one team half, with the host's staged pick (D-21). */
export function TeamHalfResult({
  team,
  statuses,
  votes,
  settings,
  canFinalize,
  ticketId,
}: TeamHalfResultProps) {
  const reduced = !!useReducedMotion();
  const storeTicket = useFinalizePicks((s) => s.ticketId);
  const storePicks = useFinalizePicks((s) => s.picks);
  const setPick = useFinalizePicks((s) => s.setPick);
  const clearPick = useFinalizePicks((s) => s.clearPick);
  const [choice, setChoice] = useState<string | null>(null);

  const agreement = statuses[team];
  const result = describeTeamResult(agreement, votes, settings);
  const resultKey = result.kind === 'none' ? 'none' : `${result.kind}:${result.points}`;

  // Cross-fade the result text when it changes (D-20).
  const [fade, setFade] = useState(false);
  const prevKey = useRef(resultKey);
  useEffect(() => {
    if (prevKey.current === resultKey) return;
    prevKey.current = resultKey;
    if (reduced) return;
    setFade(true);
    const t = setTimeout(() => setFade(false), 150);
    return () => clearTimeout(t);
  }, [resultKey, reduced]);

  if (agreement.status === 'absent') return null;

  const kind = getPickKind(statuses, team);
  const consensus = result.kind === 'consensus';
  const deck = buildDeck(settings);
  const stored = storeTicket === ticketId ? storePicks : {};
  const validPick = getValidPicks(statuses, stored, deck)[team];
  const defaultChoice = result.kind === 'nearest' ? String(result.points) : '';
  const selected = choice ?? defaultChoice;
  const selectedNum = selected === '' ? undefined : Number(selected);
  const showHost = canFinalize && (kind === 'voted' || kind === 'deck');

  return (
    <div
      data-testid={`team-result-${team}`}
      className={`bg-gray-800 border rounded p-2 ${consensus ? 'border-green-400' : 'border-gray-600'}`}
    >
      <p className="text-xs font-bold uppercase text-gray-300">{TEAM_NAME[team]}</p>
      <p className="text-xs text-gray-300 break-words">{formatVoteSpread(votes, settings)}</p>
      <p
        className="text-sm text-white transition-opacity duration-150"
        style={{ opacity: fade ? 0 : 1 }}
      >
        {result.kind === 'none' ? (
          'No estimate'
        ) : (
          <>
            {consensus ? '✅ Consensus:' : 'Nearest:'}{' '}
            <span className="text-xl font-bold text-[#ffd700]">{result.label}</span>
          </>
        )}
      </p>
      {showHost &&
        (validPick !== undefined ? (
          <div className="flex items-center gap-2 mt-1">
            <span className="text-sm font-bold text-white">
              Picked: {voteLabel(validPick, settings)}
            </span>
            <RetroButton
              variant="secondary"
              size="sm"
              className="min-h-[44px]"
              onClick={() => clearPick(ticketId, team)}
            >
              Change
            </RetroButton>
          </div>
        ) : (
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <select
              aria-label={`${TEAM_NAME[team]} finalize value`}
              className="min-h-[44px] bg-gray-700 text-white rounded px-2"
              value={selected}
              onChange={(e) => setChoice(e.target.value)}
            >
              <option value="">Pick a card</option>
              {deck.map((d) => (
                <option key={d.estimate} value={String(d.estimate)}>
                  {d.label}
                </option>
              ))}
            </select>
            <RetroButton
              size="sm"
              className="min-h-[44px]"
              disabled={selectedNum === undefined}
              onClick={() => selectedNum !== undefined && setPick(ticketId, team, selectedNum)}
            >
              {selectedNum === undefined ? 'Finalize' : `Finalize ${voteLabel(selectedNum, settings)}`}
            </RetroButton>
          </div>
        ))}
    </div>
  );
}
