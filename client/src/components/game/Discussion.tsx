import { useGameState } from '@/lib/stores/useGameState';
import { ListedName } from './ListedName';
import { RoleBadge } from './RoleBadge';
import { PlayerActionsMenu } from './PlayerActionsMenu';
import { OfflineLabel } from './OfflineLabel';
import { RetroCard } from '@/components/ui/retro-card';
import { RetroButton } from '@/components/ui/retro-button';
import { useDiscussion } from '@/lib/hooks/useDiscussion';
import type { VoteCount } from '@/lib/utils/voteSummary';
import { isSafeJiraBaseUrl } from '@shared/jiraUrl';
import { TeamAgreementBadge } from './discussion/TeamAgreementBadge';
import { TeamFinalizePanel } from './discussion/TeamFinalizePanel';

/** How many players picked each size, e.g. "5 ×3 · 8 ×1" (#15). */
function VoteTally({ tally, teamLabel }: { tally: VoteCount[]; teamLabel: string }) {
  if (tally.length === 0) return null;

  return (
    <div
      className="mt-3 pt-3 border-t border-gray-700"
      data-testid={`vote-tally-${teamLabel.toLowerCase()}`}
    >
      <div className="text-xs text-gray-400 mb-2">Votes by size</div>
      <ul className="flex flex-wrap gap-2" aria-label={`${teamLabel} votes by size`}>
        {tally.map(({ value, count }) => (
          <li
            key={value}
            className="flex items-center gap-1 px-2 py-1 rounded bg-gray-800 border border-gray-600 text-sm"
            aria-label={`${count} ${count === 1 ? 'vote' : 'votes'} for ${value}`}
          >
            <span className="font-bold text-white">{value}</span>
            <span className="text-gray-400">×{count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Discussion({ hideObjectiveCard = false }: { hideObjectiveCard?: boolean } = {}) {
  const discussion = useDiscussion();
  const jiraBaseUrl = useGameState((s) => s.currentLobby?.jiraSettings?.baseUrl);
  const estimationSettings = useGameState((s) => s.currentLobby?.estimationSettings);
  const developerCount = useGameState((s) => s.currentLobby?.teams.developers.length ?? 0);
  const qaCount = useGameState((s) => s.currentLobby?.teams.qa.length ?? 0);
  const playerId = useGameState((s) => s.currentPlayer?.id);
  const playerTeam = useGameState((s) => s.currentPlayer?.team);

  if (!discussion) return null;

  const {
    ticket: currentTicket, statuses, allAgreed, noTeamTakesPart, autoAdvance, votes, tallies,
    options, selected: selectedScore, select, ownVote, hasChange, canVote, canRunRound,
    updateVote, advance, finalize, offlineWithoutVote, offlineIds, onRemoveConfirmChange,
  } = discussion;
  const developersWithVotes = votes.developers;
  const qaWithVotes = votes.qa;
  // Voters first, then the offline players who never voted.
  const developerRows = [
    ...developersWithVotes,
    ...offlineWithoutVote.developers.map((p) => ({ ...p, score: undefined })),
  ];
  const qaRows = [...qaWithVotes, ...offlineWithoutVote.qa.map((p) => ({ ...p, score: undefined }))];

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Current Ticket. Simple mode shows it in SimpleTicketCard instead. */}
      {!hideObjectiveCard && (
        <RetroCard title="Current Objective">
          <div className="space-y-2">
            <h3 className="text-lg font-bold text-yellow-400">
              {isSafeJiraBaseUrl(jiraBaseUrl) ? (
                <a
                  href={`${jiraBaseUrl}${currentTicket.title}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-yellow-400 hover:text-yellow-300 hover:underline"
                >
                  {currentTicket.title}
                </a>
              ) : (
                currentTicket.title
              )}
            </h3>
            <p className="text-sm text-gray-400">{currentTicket.description}</p>
          </div>
        </RetroCard>
      )}

      {/* Discussion Status */}
      <RetroCard title="Team Discussion">
        <div className="space-y-4">
          <div className="text-center">
            {/* Polite live region: announces when every team agrees (or stops agreeing). */}
            <div role="status" aria-live="polite">
              {allAgreed ? (
                <div className="text-green-400 text-lg font-bold">
                  {autoAdvance ? 'Consensus Reached! Auto-advancing soon...' : 'Every team agreed. The host can advance.'}
                </div>
              ) : (
                <div className="text-orange-400 text-lg">
                  Team Discussion in Progress
                </div>
              )}
            </div>
            {canRunRound && (
              <div className="mt-3 space-y-1">
                <button
                  disabled={!allAgreed}
                  onClick={advance}
                  className="min-h-[44px] px-4 py-2 bg-yellow-600 hover:bg-yellow-500 text-white font-bold rounded border-2 border-yellow-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Advance Now (Host)
                </button>
                {!allAgreed && (
                  <p className="text-xs text-gray-400">
                    {/* D-16: with no team taking part there is no agreement to wait for. */}
                    {noTeamTakesPart
                      ? 'No team is taking part. Finalize the ticket below.'
                      : 'Advance Now unlocks when every team agrees.'}
                  </p>
                )}
              </div>
            )}
            <p className="text-sm text-gray-400 mt-2">
              Review individual votes below and update your estimate if needed
            </p>
          </div>

          {/* Per-team finalize: the host's way out of a discussion the teams can't settle. */}
          {canRunRound && !allAgreed && (
            <TeamFinalizePanel
              statuses={statuses}
              estimationSettings={estimationSettings}
              onFinalize={finalize}
            />
          )}
        </div>
      </RetroCard>

      {/* Individual Votes by Team */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6" data-player-list tabIndex={-1}>
        {/* Developers Team */}
        {developerCount > 0 && (
          <RetroCard title="👨‍💻 Developers">
            <div className="flex justify-end mb-2">
              <TeamAgreementBadge team="developers" agreement={statuses.developers} />
            </div>
            <div className="space-y-3 max-h-64 overflow-y-auto" data-player-list tabIndex={-1}>
              {developersWithVotes.length === 0 && (
                <div className="text-center text-gray-400 py-4">
                  No votes submitted yet
                </div>
              )}
              {developerRows.map((player) => {
                const offline = offlineIds.includes(player.id);
                return (
                  <div 
                    key={player.id}
                    className={`flex items-center justify-between p-3 rounded border ${
                      statuses.developers.status === 'agreed' ? 'bg-green-900/30 border-green-500/30' : 'bg-blue-900/30 border-blue-500/30'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className={`text-lg ${offline ? 'opacity-50' : ''}`}>{player.avatar === 'wizard' ? '🧙‍♂️' : player.avatar === 'warrior' ? '⚔️' : player.avatar === 'ranger' ? '🏹' : player.avatar === 'cleric' ? '⚡' : player.avatar === 'rogue' ? '🗡️' : '🎭'}</div>
                      <div className={offline ? 'min-w-[84px]' : 'min-w-0'}>
                        <div className={`font-semibold ${offline ? 'text-[#b0b0b0]' : 'text-blue-300'} flex flex-wrap items-center gap-1`}>
                          <ListedName name={player.name} className="min-w-0" offline={offline} />
                          <span className="shrink-0 empty:hidden"><RoleBadge playerId={player.id} /></span>
                        </div>
                        {offline && <OfflineLabel />}
                        {player.id === playerId && (
                          <div className="text-xs text-blue-400">You</div>
                        )}
                      </div>
                    </div>
                    <div className={`relative text-xl font-bold px-3 py-1 rounded ${
                      typeof player.score === 'number' 
                        ? 'text-white bg-blue-600' 
                        : 'text-gray-300 bg-gray-600'
                    }`}>
                      {player.score ?? (
                        <>
                          <span aria-hidden="true">-</span>
                          <span className="sr-only">no vote</span>
                        </>
                      )}
                    </div>
                    <PlayerActionsMenu
                      player={player}
                      onRemoveConfirmChange={(open) => onRemoveConfirmChange(player.id, open)}
                    />
                  </div>
                );
              })}
            </div>
            <VoteTally tally={tallies.developers} teamLabel="Developers" />
          </RetroCard>
        )}

        {/* QA Team */}
        {qaCount > 0 && (
          <RetroCard title="🧪 QA Engineers">
            <div className="flex justify-end mb-2">
              <TeamAgreementBadge team="qa" agreement={statuses.qa} />
            </div>
            <div className="space-y-3 max-h-64 overflow-y-auto" data-player-list tabIndex={-1}>
              {qaWithVotes.length === 0 && (
                <div className="text-center text-gray-400 py-4">
                  No votes submitted yet
                </div>
              )}
              {qaRows.map((player) => {
                const offline = offlineIds.includes(player.id);
                return (
                  <div 
                    key={player.id}
                    className={`flex items-center justify-between p-3 rounded border ${
                      statuses.qa.status === 'agreed' ? 'bg-green-900/30 border-green-500/30' : 'bg-red-900/30 border-red-500/30'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className={`text-lg ${offline ? 'opacity-50' : ''}`}>{player.avatar === 'wizard' ? '🧙‍♂️' : player.avatar === 'warrior' ? '⚔️' : player.avatar === 'ranger' ? '🏹' : player.avatar === 'cleric' ? '⚡' : player.avatar === 'rogue' ? '🗡️' : '🎭'}</div>
                      <div className={offline ? 'min-w-[84px]' : 'min-w-0'}>
                        <div className={`font-semibold ${offline ? 'text-[#b0b0b0]' : 'text-green-300'} flex flex-wrap items-center gap-1`}>
                          <ListedName name={player.name} className="min-w-0" offline={offline} />
                          <span className="shrink-0 empty:hidden"><RoleBadge playerId={player.id} /></span>
                        </div>
                        {offline && <OfflineLabel />}
                        {player.id === playerId && (
                          <div className="text-xs text-green-400">You</div>
                        )}
                      </div>
                    </div>
                    <div className={`relative text-xl font-bold px-3 py-1 rounded ${
                      typeof player.score === 'number' 
                        ? 'text-white bg-green-600' 
                        : 'text-gray-300 bg-gray-600'
                    }`}>
                      {player.score ?? (
                        <>
                          <span aria-hidden="true">-</span>
                          <span className="sr-only">no vote</span>
                        </>
                      )}
                    </div>
                    <PlayerActionsMenu
                      player={player}
                      onRemoveConfirmChange={(open) => onRemoveConfirmChange(player.id, open)}
                    />
                  </div>
                );
              })}
            </div>
            <VoteTally tally={tallies.qa} teamLabel="QA" />
          </RetroCard>
        )}
      </div>

      {/* Update Vote Section - Only for developers and QA */}
      {canVote && (
        <RetroCard title="Update Your Estimate">
          <div className="space-y-4">
            <div className="text-center">
              <p className="text-sm mb-4">
                Current vote: <span className="font-bold text-yellow-400">{ownVote}</span>
              </p>
              <p className="text-sm text-gray-400">
                Change your estimate based on team discussion:
              </p>
            </div>
            
            <div className="fibonacci-grid">
              {options.map(({ option, value, label }) => (
                <RetroButton
                  key={option}
                  variant={selectedScore === value ? 'primary' : 'secondary'}
                  onClick={() => select(value)}
                  className="text-lg font-bold"
                >
                  {label}
                </RetroButton>
              ))}
            </div>

            <div className="text-center">
              <RetroButton
                variant="accent"
                onClick={updateVote}
                disabled={!hasChange}
                className="px-8"
              >
                {selectedScore === ownVote ? 'No Change' : 'Update Vote'}
              </RetroButton>
            </div>
          </div>
        </RetroCard>
      )}

      {/* Spectator Message */}
      {playerTeam === 'spectators' && (
        <RetroCard title="Spectator View">
          <div className="text-center space-y-4">
            <div className="text-yellow-400 text-lg font-bold">
              🎭 Spectator Mode 🎭
            </div>
            <p className="text-sm text-gray-400">
              You&apos;re watching the team discussion. Players can update their estimates above!
            </p>
          </div>
        </RetroCard>
      )}
    </div>
  );
}