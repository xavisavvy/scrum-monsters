import type { VoteValue } from '@shared/voteValue';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useCanPerform } from '@/lib/permissions';
import { RoleBadge } from './RoleBadge';
import { PlayerActionsMenu } from './PlayerActionsMenu';
import { RetroCard } from '@/components/ui/retro-card';
import { RetroButton } from '@/components/ui/retro-button';
import { useState, useEffect } from 'react';
import { Player } from '@shared/gameEvents';
import { getScoringOptions, getScoreDisplayText, toSubmittedScore } from '@/lib/estimationScale';
import { countVotes, sortByVote } from '@/lib/utils/voteSummary';
import { isSafeJiraBaseUrl } from '@shared/jiraUrl';
import { computeTeamStatuses, allParticipatingAgreed, needsTicketPick } from '@shared/teamConsensus';
import { TeamAgreementBadge } from './discussion/TeamAgreementBadge';
import { TeamFinalizePanel } from './discussion/TeamFinalizePanel';

type PlayerWithScore = Player & { score: VoteValue };

/** How many players picked each size, e.g. "5 ×3 · 8 ×1" (#15). */
function VoteTally({ players, teamLabel }: { players: PlayerWithScore[]; teamLabel: string }) {
  const tally = countVotes(players.map((p) => p.score));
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
  const { currentLobby, currentPlayer } = useGameState();
  const { emit, socket } = useWebSocket();
  const canRunRound = useCanPerform('run_round');
  const [selectedScore, setSelectedScore] = useState<VoteValue | null>(null);

  // Auto-select current player's score when component mounts
  useEffect(() => {
    if (currentPlayer?.currentScore !== undefined) {
      setSelectedScore(currentPlayer.currentScore);
    }
  }, [currentPlayer?.currentScore]);

  const handleUpdateVote = () => {
    if (selectedScore === null || !currentPlayer || currentPlayer.team === 'spectators') return;

    emit('update_discussion_vote', { score: selectedScore });
  };

  if (!currentLobby || !currentPlayer) return null;


  const currentTicket = currentLobby.currentTicket;
  if (!currentTicket) return null;

  // Players with votes, per team, sorted by vote (lowest first, '?' last) so
  // the people at either end who need to negotiate stand out (#14).
  const withVotes = (players: Player[]): PlayerWithScore[] =>
    sortByVote(
      players
        .filter((p: Player) => p.currentScore !== undefined)
        .map((p: Player) => ({ ...p, score: p.currentScore! })),
      (p) => p.score,
    );

  const developersWithVotes = withVotes(currentLobby.teams.developers);
  const qaWithVotes = withVotes(currentLobby.teams.qa);

  // Same rule the server uses (D-04), fed from the same rosters the cards list.
  // WR-01: the server publishes statuses from the reveal roster; the local computation only
  // covers the moment before the first estimation:discussion_status arrives.
  const published = currentLobby.discussionStatus;
  const statuses = published && published.ticketId === currentTicket.id
    ? published.teamStatuses
    : computeTeamStatuses([...currentLobby.teams.developers, ...currentLobby.teams.qa]);
  const allAgreed = allParticipatingAgreed(statuses);
  const autoAdvance = currentLobby.estimationSettings?.autoAdvance === true;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Current Ticket. Simple mode shows it in SimpleTicketCard instead. */}
      {!hideObjectiveCard && (
        <RetroCard title="Current Objective">
          <div className="space-y-2">
            <h3 className="text-lg font-bold text-yellow-400">
              {isSafeJiraBaseUrl(currentLobby.jiraSettings?.baseUrl) ? (
                <a
                  href={`${currentLobby.jiraSettings.baseUrl}${currentTicket.title}`}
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
                  onClick={() => {
                    if (!allAgreed || currentLobby.gamePhase !== 'discussion') return;
                    socket?.emit('advancePhaseNow', {
                      lobbyId: currentLobby.id,
                      playerId: currentPlayer.id,
                    });
                  }}
                  className="min-h-[44px] px-4 py-2 bg-yellow-600 hover:bg-yellow-500 text-white font-bold rounded border-2 border-yellow-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Advance Now (Host)
                </button>
                {!allAgreed && (
                  <p className="text-xs text-gray-400">
                    {/* D-16: with no team taking part there is no agreement to wait for. */}
                    {needsTicketPick(statuses)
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
              estimationSettings={currentLobby.estimationSettings}
              onFinalize={(picks) => socket?.emit('finalize_estimate', picks)}
            />
          )}
        </div>
      </RetroCard>

      {/* Individual Votes by Team */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Developers Team */}
        {currentLobby.teams.developers.length > 0 && (
          <RetroCard title="👨‍💻 Developers">
            <div className="flex justify-end mb-2">
              <TeamAgreementBadge team="developers" agreement={statuses.developers} />
            </div>
            <div className="space-y-3 max-h-64 overflow-y-auto">
              {developersWithVotes.map((player: PlayerWithScore) => (
                <div 
                  key={player.id}
                  className={`flex items-center justify-between p-3 rounded border ${
                    statuses.developers.status === 'agreed' ? 'bg-green-900/30 border-green-500/30' : 'bg-blue-900/30 border-blue-500/30'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="text-lg">{player.avatar === 'wizard' ? '🧙‍♂️' : player.avatar === 'warrior' ? '⚔️' : player.avatar === 'ranger' ? '🏹' : player.avatar === 'cleric' ? '⚡' : player.avatar === 'rogue' ? '🗡️' : '🎭'}</div>
                    <div>
                      <div className="font-semibold text-blue-300 flex items-center gap-1">{player.name} <RoleBadge playerId={player.id} /></div>
                      {player.id === currentPlayer.id && (
                        <div className="text-xs text-blue-400">You</div>
                      )}
                    </div>
                  </div>
                  <div className={`text-xl font-bold px-3 py-1 rounded ${
                    typeof player.score === 'number' 
                      ? 'text-white bg-blue-600' 
                      : 'text-gray-300 bg-gray-600'
                  }`}>
                    {player.score}
                  </div>
                  <PlayerActionsMenu player={player} />
                </div>
              ))}
              {developersWithVotes.length === 0 && (
                <div className="text-center text-gray-400 py-4">
                  No votes submitted yet
                </div>
              )}
            </div>
            <VoteTally players={developersWithVotes} teamLabel="Developers" />
          </RetroCard>
        )}

        {/* QA Team */}
        {currentLobby.teams.qa.length > 0 && (
          <RetroCard title="🧪 QA Engineers">
            <div className="flex justify-end mb-2">
              <TeamAgreementBadge team="qa" agreement={statuses.qa} />
            </div>
            <div className="space-y-3 max-h-64 overflow-y-auto">
              {qaWithVotes.map((player: PlayerWithScore) => (
                <div 
                  key={player.id}
                  className={`flex items-center justify-between p-3 rounded border ${
                    statuses.qa.status === 'agreed' ? 'bg-green-900/30 border-green-500/30' : 'bg-red-900/30 border-red-500/30'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="text-lg">{player.avatar === 'wizard' ? '🧙‍♂️' : player.avatar === 'warrior' ? '⚔️' : player.avatar === 'ranger' ? '🏹' : player.avatar === 'cleric' ? '⚡' : player.avatar === 'rogue' ? '🗡️' : '🎭'}</div>
                    <div>
                      <div className="font-semibold text-green-300 flex items-center gap-1">{player.name} <RoleBadge playerId={player.id} /></div>
                      {player.id === currentPlayer.id && (
                        <div className="text-xs text-green-400">You</div>
                      )}
                    </div>
                  </div>
                  <div className={`text-xl font-bold px-3 py-1 rounded ${
                    typeof player.score === 'number' 
                      ? 'text-white bg-green-600' 
                      : 'text-gray-300 bg-gray-600'
                  }`}>
                    {player.score}
                  </div>
                  <PlayerActionsMenu player={player} />
                </div>
              ))}
              {qaWithVotes.length === 0 && (
                <div className="text-center text-gray-400 py-4">
                  No votes submitted yet
                </div>
              )}
            </div>
            <VoteTally players={qaWithVotes} teamLabel="QA" />
          </RetroCard>
        )}
      </div>

      {/* Update Vote Section - Only for developers and QA */}
      {(currentPlayer.team === 'developers' || currentPlayer.team === 'qa') && (
        <RetroCard title="Update Your Estimate">
          <div className="space-y-4">
            <div className="text-center">
              <p className="text-sm mb-4">
                Current vote: <span className="font-bold text-yellow-400">{currentPlayer.currentScore}</span>
              </p>
              <p className="text-sm text-gray-400">
                Change your estimate based on team discussion:
              </p>
            </div>
            
            <div className="fibonacci-grid">
              {[...getScoringOptions(currentLobby.estimationSettings), '?'].map(option => {
                // Selection is kept in story points, the unit of currentPlayer.currentScore.
                const submitted = toSubmittedScore(option, currentLobby.estimationSettings);
                return (
                  <RetroButton
                    key={option}
                    variant={selectedScore === submitted ? 'primary' : 'secondary'}
                    onClick={() => setSelectedScore(submitted)}
                    className="text-lg font-bold"
                  >
                    {getScoreDisplayText(option, currentLobby.estimationSettings)}
                  </RetroButton>
                );
              })}
            </div>

            <div className="text-center">
              <RetroButton
                variant="accent"
                onClick={handleUpdateVote}
                disabled={selectedScore === null || selectedScore === currentPlayer.currentScore}
                className="px-8"
              >
                {selectedScore === currentPlayer.currentScore ? 'No Change' : 'Update Vote'}
              </RetroButton>
            </div>
          </div>
        </RetroCard>
      )}

      {/* Spectator Message */}
      {currentPlayer.team === 'spectators' && (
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