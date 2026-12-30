import { useRef, type ReactNode } from 'react';
import { voteLabel } from '@shared/nearestCard';
import type { EstimationSettings, Player } from '@shared/gameEvents';
import { isBreakVote } from '@shared/voteValue';
import { useGameState } from '@/lib/stores/useGameState';
import { ignoreTapsBriefly } from '@/lib/utils/ignoreTaps';
import { BreakGlyph } from '../BreakGlyph';
import type { SeatTeam } from '../table/tableGeometry';
import { hasVoted } from '../table/throwEligibility';
import { seatOrder } from './phoneSeatPlan';
import { PlayerListSheet, PlayerRow } from './PlayerRow';

type Voter = Player & { team: SeatTeam };

const TEAMS: { team: SeatTeam; label: string }[] = [
  { team: 'developers', label: 'Developers' },
  { team: 'qa', label: 'QA' },
];

const isVoter = (p: Player): p is Voter => p.team === 'developers' || p.team === 'qa';

function rowState(
  p: Voter,
  revealed: boolean,
  isOffline: boolean,
  settings?: EstimationSettings,
): { state: ReactNode; stateLabel?: string } {
  if (!revealed) {
    if (isOffline) return { state: 'Offline' };
    return { state: hasVoted(p) ? 'Voted' : 'Not yet' };
  }
  const vote = p.currentScore;
  const shown = (state: ReactNode) => (isOffline ? <>Offline, {state}</> : state);
  const prefix = isOffline ? 'offline, ' : '';
  if (vote === undefined) return { state: isOffline ? 'Offline' : 'No vote', stateLabel: `${prefix}No vote` };
  if (isBreakVote(vote)) return { state: shown(<BreakGlyph />), stateLabel: `${prefix}needs a break` };
  const label = voteLabel(vote, settings);
  return { state: shown(label), stateLabel: `${prefix}voted ${label}` };
}

interface PlayersListProps {
  /** null = closed; else the team scrolled into view. */
  team: SeatTeam | null;
  onClose: () => void;
  onPick: (playerId: string) => void;
  onCloseAutoFocus?: (e: Event) => void;
}

/** Everyone at the table (D-01), so nobody behind "+N" is out of reach. */
export function PlayersList({ team, onClose, onPick, onCloseAutoFocus }: PlayersListProps) {
  // Null while closed, so votes do not render a list nobody sees.
  const lobby = useGameState((s) => (team ? s.currentLobby : null));
  const viewerId = useGameState((s) => s.currentPlayer?.id);
  const sections = useRef<Partial<Record<SeatTeam, HTMLElement | null>>>({});

  const revealed = lobby?.gamePhase === 'discussion' || lobby?.gamePhase === 'reveal';
  const voters = (lobby?.players ?? []).filter(isVoter);

  return (
    <PlayerListSheet
      open={team !== null}
      empty={voters.length === 0}
      title="Players"
      testId="players-list"
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      onOpenAutoFocus={(e) => {
        const section = team && sections.current[team];
        if (!section) return;
        // Else the focus goes to the first row, which may be scrolled away.
        e.preventDefault();
        section.querySelector('h3')?.scrollIntoView({ block: 'start' });
        section.querySelector('button')?.focus({ preventScroll: true });
      }}
    >
      {TEAMS.map(({ team: side, label }) => {
        const members = seatOrder(voters, side);
        if (members.length === 0) return null;
        const count = revealed ? '' : ` ${members.filter(hasVoted).length}/${members.length}`;
        return (
          <section
            key={side}
            className="psp-team"
            ref={(el) => {
              sections.current[side] = el;
            }}
          >
            <h3 className="psp-heading">{`${label}${count}`}</h3>
            <ul>
              {members.map((p) => {
                const isOffline = !!lobby?.offlinePlayerIds?.includes(p.id);
                return (
                  <li key={p.id}>
                    <PlayerRow
                      player={p}
                      isSelf={p.id === viewerId}
                      isOffline={isOffline}
                      {...rowState(p, revealed, isOffline, lobby?.estimationSettings)}
                      onClick={() => {
                        ignoreTapsBriefly();
                        onClose();
                        onPick(p.id);
                      }}
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </PlayerListSheet>
  );
}
