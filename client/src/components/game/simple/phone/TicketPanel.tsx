import { useEffect, useRef } from 'react';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useGameState } from '@/lib/stores/useGameState';
import { ignoreTapsBriefly } from '@/lib/utils/ignoreTaps';
import { formatVoteSpread } from '@shared/nearestCard';
import { TicketTitleLink } from '../../endScreens/TicketResultRow';
import { useTicketPosition } from '../SimpleTicketCard';
import './phone-header.css';

const TEAMS = [
  ['developers', 'Developers'],
  ['qa', 'QA'],
] as const;

/** Mounted in discussion only, so no vote is read before the reveal. */
function VoteSpread() {
  const players = useGameState((s) => s.currentLobby?.players);
  const settings = useGameState((s) => s.currentLobby?.estimationSettings);

  return (
    <div>
      {TEAMS.map(([team, name]) => {
        const members = (players ?? []).filter((p) => p.team === team);
        if (members.length === 0) return null;
        return (
          <p key={team} className="psh-spread" data-testid={`vote-spread-${team}`}>
            <span className="psh-spread-team">{name}</span>{' '}
            <span>{formatVoteSpread(members.map((p) => p.currentScore), settings)}</span>
          </p>
        );
      })}
    </div>
  );
}

/** The ticket in full and, after the reveal, how each team voted. */
export function TicketPanel({ open, onOpenChange }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const ticket = useGameState((s) => s.currentLobby?.currentTicket);
  const position = useTicketPosition();
  const jiraBaseUrl = useGameState((s) => s.currentLobby?.jiraSettings?.baseUrl);
  const gamePhase = useGameState((s) => s.currentLobby?.gamePhase);

  const shownPhase = useRef(gamePhase);
  useEffect(() => {
    if (shownPhase.current === gamePhase) return;
    shownPhase.current = gamePhase;
    if (open) onOpenChange(false);
  }, [gamePhase, open, onOpenChange]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // The sheet lies over the cards and the host's row.
        if (!next) ignoreTapsBriefly();
        onOpenChange(next);
      }}
    >
      <DialogContent size="sm" aria-describedby={undefined} data-testid="ticket-panel">
        <DialogHeader>
          <DialogTitle>
            {position ? `Ticket ${position.n} of ${position.total}` : 'Ticket'}
          </DialogTitle>
        </DialogHeader>
        <DialogBody className="psh-panel">
          {ticket && (
            <h3 className="font-bold">
              <TicketTitleLink
                title={ticket.title}
                jiraBaseUrl={jiraBaseUrl}
                linkClassName="psh-link phone-focus"
              />
            </h3>
          )}
          {ticket?.description && <p className="psh-description">{ticket.description}</p>}
          {gamePhase === 'discussion' && <VoteSpread />}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
