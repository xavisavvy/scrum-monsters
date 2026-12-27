import { useEffect, useRef } from 'react';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { RetroButton } from '@/components/ui/retro-button';
import type { TeamVoteCount } from '@/lib/hooks/useVoteSubmission';
import { useCanPerform } from '@/lib/permissions';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { isSafeJiraBaseUrl } from '@shared/jiraUrl';
import { NudgeButton } from '../Nudge';
import type { PhoneVote } from './phoneArena';
import { YourButtons } from './YourButtons';
import './phone-vote.css';

function TeamLine({ name, count }: { name: string; count: TeamVoteCount }) {
  return (
    <p className="pv-team">
      <span>{name}</span>{' '}
      <span>{count.total === 0 ? 'No members' : `${count.voted}/${count.total}`}</span>
    </p>
  );
}

/**
 * The ticket in full, who has voted (never what), your buttons and, for those
 * who run the round, Force Reveal.
 */
export function TicketDetails({ open, onOpenChange, vote }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vote: PhoneVote;
}) {
  const emit = useWebSocket(s => s.emit);
  const currentTicket = useGameState(s => s.currentLobby?.currentTicket);
  const jiraBaseUrl = useGameState(s => s.currentLobby?.jiraSettings?.baseUrl);
  const gamePhase = useGameState(s => s.currentLobby?.gamePhase);
  const spectator = useGameState(s => s.currentPlayer?.team === 'spectators');
  const canRunRound = useCanPerform('run_round');
  const { dev, qa, all } = vote.teams;

  const shownPhase = useRef(gamePhase);
  useEffect(() => {
    if (shownPhase.current === gamePhase) return;
    shownPhase.current = gamePhase;
    onOpenChange(false);
  }, [gamePhase, onOpenChange]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Ticket details</DialogTitle>
        </DialogHeader>
        <DialogBody className="pv-details">
          {currentTicket && (
            <div>
              <h3 className="font-bold">
                {isSafeJiraBaseUrl(jiraBaseUrl) ? (
                  <a
                    href={`${jiraBaseUrl}${currentTicket.title}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="pv-details-link phone-focus"
                  >
                    {currentTicket.title}
                  </a>
                ) : (
                  currentTicket.title
                )}
              </h3>
              <p>{currentTicket.description}</p>
            </div>
          )}
          <div>
            <TeamLine name="Developers" count={dev} />
            <TeamLine name="QA Engineers" count={qa} />
            <TeamLine name="All" count={all} />
          </div>
          <div className="text-center empty:hidden"><NudgeButton className="phone-focus" /></div>
          {spectator && <p>You are watching. Developers and QA vote.</p>}
          {vote.submitted && !spectator && <YourButtons />}
          {canRunRound && gamePhase === 'battle' && all.voted > 0 && (
            <div className="text-center">
              <RetroButton
                variant="secondary"
                size="sm"
                className="phone-focus"
                onClick={() => emit('force_reveal')}
              >
                Force Reveal Scores
              </RetroButton>
              <p className="mt-1 text-xs text-gray-400">
                Host only: Reveal scores without waiting for all votes
              </p>
            </div>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
