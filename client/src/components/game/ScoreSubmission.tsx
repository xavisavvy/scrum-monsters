import React, { useState, useEffect } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { toast } from 'sonner';
import { RetroButton } from '@/components/ui/retro-button';
import { RetroCard } from '@/components/ui/retro-card';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useGameState, selectOwnHasSubmitted } from '@/lib/stores/useGameState';
import { useCanPerform } from '@/lib/permissions';
import { getScoringOptions, getScoreDisplayText, toSubmittedScore } from '@/lib/estimationScale';
import { isSafeJiraBaseUrl } from '@shared/jiraUrl';
import { SimpleHand } from './simple/SimpleHand';

const voteCardSpring = { type: 'spring' as const, stiffness: 300, damping: 20 };
const selectedGlow = { scale: 1.05, boxShadow: '0 0 20px rgba(234, 179, 8, 0.6)' };
const unselectedGlow = { scale: 1, boxShadow: '0 0 0px rgba(0, 0, 0, 0)' };

/**
 * variant 'simple' renders only the card deck (Phase 56 D-02): the Simple screen
 * has its own ticket card, voter list and host bar. Default 'battle' is unchanged.
 */
export function ScoreSubmission(
  { variant = 'battle', layout = 'grid' }: { variant?: 'battle' | 'simple'; layout?: 'grid' | 'hand' } = {},
) {
  const [selectedScore, setSelectedScore] = useState<number | string | '?' | null>(null);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const emit = useWebSocket(s => s.emit);
  // Narrow selectors: a boss HP update replaces currentLobby but keeps these
  // slices referentially equal, so this panel does not re-render on it.
  const estimationSettings = useGameState(s => s.currentLobby?.estimationSettings);
  const currentTicket = useGameState(s => s.currentLobby?.currentTicket);
  const players = useGameState(s => s.currentLobby?.players);
  const jiraBaseUrl = useGameState(s => s.currentLobby?.jiraSettings?.baseUrl);
  const gamePhase = useGameState(s => s.currentLobby?.gamePhase);
  const hasPlayer = useGameState(s => s.currentPlayer !== null);
  const playerTeam = useGameState(s => s.currentPlayer?.team);
  const canRunRound = useCanPerform('run_round');
  const playerHasSubmitted = useGameState(selectOwnHasSubmitted);
  const prefersReducedMotion = useReducedMotion();


  // Reset local hasSubmitted state when server state changes
  useEffect(() => {
    if (hasPlayer && !playerHasSubmitted) {
      setHasSubmitted(false);
      setSelectedScore(null);
    }
    // Only re-run when the submission flag flips, not on every currentPlayer change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerHasSubmitted]);

  // The server's flag survives a reload; local state alone came back false and
  // re-showed the deck to a player who had already voted (walkthrough Stop 9).
  const submitted = hasSubmitted || !!playerHasSubmitted;

  const handleScoreSubmit = () => {
    if (selectedScore === null) return;

    // Convert T-shirt sizes to numeric points
    const scoreToSubmit = toSubmittedScore(selectedScore, estimationSettings);

    emit('submit_score', { score: scoreToSubmit });
    setHasSubmitted(true);
    toast.success('Estimate Submitted!', {
      description: `You voted ${selectedScore} story points`,
      duration: 2000,
      id: 'score-submitted',
    });
  };

  // Count submitted scores by team
  const devPlayers = players?.filter(p => p.team === 'developers') || [];
  const qaPlayers = players?.filter(p => p.team === 'qa') || [];
  const devSubmitted = devPlayers.filter(p => p.hasSubmittedScore).length;
  const qaSubmitted = qaPlayers.filter(p => p.hasSubmittedScore).length;
  
  const submittedCount = players?.filter(p => 
    p.team !== 'spectators' && p.hasSubmittedScore
  ).length || 0;
  const totalPlayers = players?.filter(p => p.team !== 'spectators').length || 0;

  if (!currentTicket || !hasPlayer) return null;
  const simple = variant === 'simple';
  // Phase 57 D-15: Simple's hand is its own component; Battle's deck stays as is.
  if (simple && layout === 'hand') return <SimpleHand />;
  // D-06: spectators have no deck in Simple mode.
  if (simple && playerTeam === 'spectators') return null;

  return (
    <div className="space-y-6">
      {/* Ticket Information */}
      {!simple && (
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
          <p className="text-sm text-gray-400">
            {currentTicket.description}
          </p>
        </div>
      </RetroCard>
      )}

      {/* Spectator Message */}
      {!simple && playerTeam === 'spectators' && (
        <RetroCard title="Spectator View">
          <div className="text-center space-y-4">
            <div className="text-yellow-400 text-lg font-bold">
              🎭 Spectator Mode 🎭
            </div>
            <p className="text-sm text-gray-400">
              You&apos;re watching the estimation process. Developers and QA teams are voting!
            </p>
            <p className="text-xs text-gray-500">
              Future feature: You&apos;ll be able to control lair animations and other fun spectator activities!
            </p>
          </div>
        </RetroCard>
      )}

      {/* Score Selection - Only for developers and QA */}
      {(playerTeam === 'developers' || playerTeam === 'qa') && !submitted && (
        <RetroCard title="Submit Your Estimate">
          <div className="space-y-4">
            <p className="text-center text-sm">
              Choose your story point estimate (or ? if you&apos;re unsure):
            </p>
            
            <div className="fibonacci-grid" key={currentTicket?.id} data-hint-target="vote-cards">
              {getScoringOptions(estimationSettings).map(option => (
                <motion.div
                  key={option}
                  animate={prefersReducedMotion ? {} : (selectedScore === option ? selectedGlow : unselectedGlow)}
                  transition={voteCardSpring}
                >
                  <RetroButton
                    className="fibonacci-button w-full"
                    onClick={() => setSelectedScore(option)}
                    variant={selectedScore === option ? 'accent' : 'primary'}
                    title={typeof option === 'string' ? `T-shirt size: ${getScoreDisplayText(option, estimationSettings)}` : undefined}
                  >
                    {getScoreDisplayText(option, estimationSettings)}
                  </RetroButton>
                </motion.div>
              ))}
              {/* Add "Don't Know" option */}
              <motion.div
                key="unknown"
                animate={prefersReducedMotion ? {} : (selectedScore === '?' ? selectedGlow : unselectedGlow)}
                transition={voteCardSpring}
              >
                <RetroButton
                  className="fibonacci-button w-full"
                  onClick={() => setSelectedScore('?')}
                  variant={selectedScore === '?' ? 'accent' : 'primary'}
                  title="I don't know / No opinion"
                >
                  ?
                </RetroButton>
              </motion.div>
            </div>
            
            <div className="text-center" data-hint-target="vote-submit">
              <RetroButton
                onClick={handleScoreSubmit}
                disabled={selectedScore === null}
                className="px-8"
                variant="accent"
              >
                Submit Score: {selectedScore ?? '?'}
              </RetroButton>
            </div>
          </div>
        </RetroCard>
      )}

      {/* Submitted Score Status - Only for developers and QA */}
      {(playerTeam === 'developers' || playerTeam === 'qa') && submitted && (
        <RetroCard title="Estimate Submitted">
          <div className="text-center space-y-4">
            <div className="text-2xl">✅</div>
            <div className="text-lg font-bold text-green-400">
              Estimate Submitted!
            </div>
            {/* Votes stay secret until reveal, even to their owner after a reload. */}
            {selectedScore !== null ? (
              <p className="text-sm">
                Your estimate: <span className="text-yellow-400 font-bold">{selectedScore}</span>
              </p>
            ) : (
              <p className="text-sm">Your vote is in.</p>
            )}
            <p className="text-xs text-gray-400">
              Waiting for other team members...
            </p>
          </div>
        </RetroCard>
      )}

      {/* Team Submission Status */}
      {!simple && (
      <RetroCard title="Team Battle Status">
        <div className="space-y-4">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13.5rem),1fr))] gap-3">
            {/* Developers Status */}
            <div className="text-center p-3 bg-blue-900/30 rounded-lg border border-blue-500/30">
              <div className="text-blue-400 font-bold text-sm mb-1">
                👨‍💻 Developers
              </div>
              <div className="text-lg font-bold">
                {devPlayers.length === 0 ? '— No members' : `${devSubmitted} / ${devPlayers.length}`}
              </div>
              <div className="text-xs text-gray-500">
                {devPlayers.length === 0 ? '' : (devSubmitted === devPlayers.length ? '✅ Ready' : '⏳ Voting...')}
              </div>
            </div>

            {/* QA Status */}
            <div className="text-center p-3 bg-green-900/30 rounded-lg border border-green-500/30">
              <div className="text-green-400 font-bold text-sm mb-1">
                🧪 QA Engineers
              </div>
              <div className="text-lg font-bold">
                {qaPlayers.length === 0 ? '— No members' : `${qaSubmitted} / ${qaPlayers.length}`}
              </div>
              <div className="text-xs text-gray-500">
                {qaPlayers.length === 0 ? '' : (qaSubmitted === qaPlayers.length ? '✅ Ready' : '⏳ Testing...')}
              </div>
            </div>
          </div>

          <div className="text-center">
            <div className="text-sm text-gray-400 mb-1">
              Overall Progress
            </div>
            <div className="text-xl font-bold retro-text-glow">
              {submittedCount} / {totalPlayers}
            </div>
            {submittedCount < totalPlayers && (
              <div className="text-xs text-gray-500 mt-2">
                {devPlayers.length > 0 && qaPlayers.length > 0 
                  ? 'Both teams must submit estimates to reveal scores...'
                  : 'All team members must submit estimates to reveal scores...'
                }
              </div>
            )}
          </div>

          {(playerTeam === 'developers' || playerTeam === 'qa') && submitted && (
            <p className="text-center text-green-400 text-sm">
              ✓ Your estimate has been submitted!
            </p>
          )}

          {/* Host Force Reveal Button */}
          {canRunRound && submittedCount > 0 && gamePhase === 'battle' && (
            <div className="text-center mt-4 pt-4 border-t border-gray-600">
              <RetroButton
                onClick={() => emit('force_reveal')}
                variant="secondary"
                size="sm"
                className="bg-red-600 hover:bg-red-700"
              >
                🚨 Force Reveal Scores
              </RetroButton>
              <div className="text-xs text-gray-500 mt-1">
                Host only: Reveal scores without waiting for all votes
              </div>
            </div>
          )}
        </div>
      </RetroCard>
      )}
    </div>
  );
}
