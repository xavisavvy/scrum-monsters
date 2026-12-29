import { useState } from 'react';
import {
  CONSENSUS_TEAMS,
  type ConsensusTeam,
  type TeamAgreement,
  type TeamStatuses,
} from '@shared/teamConsensus';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useDiscussion } from '@/lib/hooks/useDiscussion';
import { useAudio } from '@/lib/stores/useAudio';
import { useGameState } from '@/lib/stores/useGameState';
import type { VoteCount } from '@/lib/utils/voteSummary';
import { TeamFinalizePanel } from '../discussion/TeamFinalizePanel';
import { OfflineLabel } from '../OfflineLabel';
import { PlayerActionsMenu } from '../PlayerActionsMenu';
import { ListedName } from '../ListedName';
import { RoleBadge } from '../RoleBadge';
import { usePhoneArena } from './phoneArena';
import './phone-discussion.css';

type Discussion = NonNullable<ReturnType<typeof useDiscussion>>;

const TEAM_NAMES: Record<ConsensusTeam, string> = { developers: 'Developers', qa: 'QA Engineers' };

const AGREEMENT_WORDS: Record<TeamAgreement['status'], string> = {
  agreed: 'agreed',
  split: 'split',
  unsure: 'all unsure',
  skipped: 'no votes',
  absent: 'no votes',
};

function statusText(allAgreed: boolean, noTeamTakesPart: boolean, statuses: TeamStatuses) {
  if (allAgreed) return 'All teams agree';
  if (noTeamTakesPart) return 'No team voting';
  return CONSENSUS_TEAMS.some(team => statuses[team].status === 'split') ? 'Votes differ' : 'No agreement yet';
}

/** The two status lines, which open the ticket details. */
function StatusButton({ className, testId, lines }: { className: string; testId: string; lines: [string, string] }) {
  const { openTicketDetails } = usePhoneArena();
  return (
    <button
      type="button"
      className={`${className} phone-focus phone-tap`}
      data-testid={testId}
      aria-haspopup="dialog"
      onClick={openTicketDetails}
    >
      <span>{lines[0]}</span>
      <span>{lines[1]}</span>
    </button>
  );
}

function Team({ team, discussion }: { team: ConsensusTeam; discussion: Discussion }) {
  const members = useGameState(s => s.currentLobby?.teams[team].length ?? 0);
  const playerId = useGameState(s => s.currentPlayer?.id);
  if (members === 0) return null;

  const { statuses, votes, tallies, canVote, selected, select } = discussion;
  const { offlineWithoutVote, offlineIds, onRemoveConfirmChange } = discussion;
  // Voters first, then the offline players who never voted.
  const rows = [...votes[team], ...offlineWithoutVote[team].map(p => ({ ...p, score: undefined }))];
  const chip = ({ value, count }: VoteCount) =>
    canVote ? (
      <button
        key={value}
        type="button"
        className="pd-chip phone-focus phone-tap"
        data-testid="tally-chip"
        aria-pressed={selected === value}
        aria-label={`${count} ${count === 1 ? 'vote' : 'votes'} for ${value}`}
        onClick={() => {
          useAudio.getState().playButtonSelect();
          select(value);
        }}
      >
        {value} x{count}
      </button>
    ) : (
      <span key={value} className="pd-chip" data-testid="tally-chip">
        {value} x{count}
      </span>
    );

  return (
    <div>
      <h3 className="pd-heading">
        {TEAM_NAMES[team]}, {AGREEMENT_WORDS[statuses[team].status]}
      </h3>
      {votes[team].length === 0 ? (
        <p className="pd-note">No votes submitted yet</p>
      ) : (
        <div className="pd-tally">{tallies[team].map(chip)}</div>
      )}
      {rows.length > 0 && (
        <ul>
          {rows.map(player => {
            const offline = offlineIds.includes(player.id);
            return (
              <li key={player.id} className="pd-player" data-testid="vote-row">
                <span className={`pd-name${offline ? ' pd-offline text-[#b0b0b0]' : ''}`}>
                  <ListedName name={player.name} className="min-w-0" offline={offline} />
                  {offline && <OfflineLabel />}
                </span>
                {player.id === playerId && <span className="pd-you">You</span>}
                <RoleBadge playerId={player.id} compact />
                <span className="pd-value">
                  {player.score ?? (
                    <>
                      <span aria-hidden="true">-</span>
                      <span className="sr-only">no vote</span>
                    </>
                  )}
                </span>
                <PlayerActionsMenu
                  player={player}
                  onRemoveConfirmChange={open => onRemoveConfirmChange(player.id, open)}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * The discussion on a phone (D-05): the status, everyone's votes, your vote
 * buttons and one row of actions, in the voting panel's place.
 */
export function PhoneDiscussion() {
  const discussion = useDiscussion();
  const estimationSettings = useGameState(s => s.currentLobby?.estimationSettings);
  const nobody = useGameState(
    s => !s.currentLobby?.teams.developers.length && !s.currentLobby?.teams.qa.length,
  );
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  if (!discussion) return null;

  const {
    statuses, allAgreed, noTeamTakesPart, autoAdvance, options, selected, select, canVote, ownVote,
    hasChange, canRunRound, updateVote, advance, finalize,
  } = discussion;

  const lines: [string, string] = [
    statusText(allAgreed, noTeamTakesPart, statuses),
    !canVote ? 'Spectating' : ownVote === undefined ? 'No vote yet' : `Your vote ${ownVote}`,
  ];
  const canFinalize = canRunRound && !allAgreed;
  const sentence =
    allAgreed && autoAdvance ? 'Consensus Reached! Auto-advancing soon...'
    : !canRunRound ? null
    : allAgreed ? 'Every team agreed. The host can advance.'
    : noTeamTakesPart ? 'No team is taking part. Finalize the ticket to go on.'
    : 'Advance Now unlocks when every team agrees.';
  // Sideways the list shows about three lines: the votes come before this hint.
  const hintBelow = canFinalize && !noTeamTakesPart;
  const goldAdvance = canRunRound && allAgreed;

  return (
    <div className="pd-panel" data-testid="discussion-panel">
      <StatusButton className="pd-status" testId="status-row" lines={lines} />

      <div className="pd-list" data-testid="votes-list" data-player-list role="group" aria-label="Votes" tabIndex={0}>
        <StatusButton className="pd-status-short" testId="status-line" lines={lines} />
        {canFinalize && (
          <button type="button" className="pd-action pd-finalize phone-focus phone-tap" onClick={() => setFinalizeOpen(true)}>
            Finalize ticket
          </button>
        )}
        {sentence && !hintBelow && <p className="pd-note">{sentence}</p>}
        {nobody && <p className="pd-note">No votes submitted yet</p>}
        {CONSENSUS_TEAMS.map(team => (
          <Team key={team} team={team} discussion={discussion} />
        ))}
        {sentence && hintBelow && <p className="pd-note">{sentence}</p>}
      </div>

      {canVote && (
        <div className="pd-grid" role="group" aria-label="Your estimate">
          {options.map(({ option, value, label }) => {
            // A T-shirt label is "M (8pt)": the size and, below it, the points.
            const points = /\((\d+pt)\)$/.exec(label)?.[1];
            return (
              <button
                key={option}
                type="button"
                className="pd-vote phone-focus phone-tap"
                data-testid="vote-button"
                aria-pressed={selected === value}
                aria-label={option === '?' ? 'Not sure' : undefined}
                onClick={() => {
                  useAudio.getState().playButtonSelect();
                  select(value);
                }}
              >
                {points ? option : label}
                {points && <span className="pd-points">{points}</span>}
              </button>
            );
          })}
        </div>
      )}

      {(canVote || canRunRound) && (
        <div className="pd-actions" data-testid="action-row">
          {canVote && (
            <button
              type="button"
              className={`pd-action phone-focus phone-tap${goldAdvance ? '' : ' pd-gold'}`}
              disabled={!hasChange}
              onClick={updateVote}
            >
              {hasChange ? 'Update Vote' : 'No Change'}
            </button>
          )}
          {canRunRound && (
            <button
              type="button"
              className={`pd-action phone-focus phone-tap${goldAdvance ? ' pd-gold' : ''}`}
              disabled={!allAgreed}
              onClick={advance}
            >
              Advance Now
            </button>
          )}
        </div>
      )}

      {/* Closes by itself once there is nothing left to finalize. */}
      <Dialog open={finalizeOpen && canFinalize} onOpenChange={setFinalizeOpen}>
        <DialogContent size="sm" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Finalize ticket</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <TeamFinalizePanel
              statuses={statuses}
              estimationSettings={estimationSettings}
              onFinalize={finalize}
              confirmVariant="secondary"
            />
          </DialogBody>
        </DialogContent>
      </Dialog>
    </div>
  );
}
