import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { countBreakVotes, voteLabel } from '@shared/nearestCard';
import { isCoHost } from '@shared/permissions';
import type { Player } from '@shared/gameEvents';
import { useGameState } from '@/lib/stores/useGameState';
import { useQuality } from '@/lib/settings/qualitySettings';
import { BreakGlyph } from '../BreakGlyph';
import { SrVoterList, type TableVoter } from '../table/SrVoterList';
import { getFlipDelayMs, getFlipRanks, type SeatTeam } from '../table/tableGeometry';
import { hasVoted } from '../table/throwEligibility';
import { useSeatStatus } from '../table/useSeatStatus';
import { MoreSeat } from './MoreSeat';
import { PhoneSeat } from './PhoneSeat';
import { planSeats, type PlanVoter } from './phoneSeatPlan';
import './phone-seats.css';

const TEAMS: { team: SeatTeam; label: string }[] = [
  { team: 'developers', label: 'Developers' },
  { team: 'qa', label: 'QA' },
];

type Voter = Player & { team: SeatTeam };
const isVoter = (p: Player): p is Voter => p.team === 'developers' || p.team === 'qa';

/** The table on phones: team labels, seats in rows or pairs, and "+N" for who does not fit. */
export function PhoneTable({ layoutState, onOpenPlayer, onOpenPlayers, onLayoutKey }: {
  /** Changes with the screen's state; the table measures itself again before the next paint. */
  layoutState: string;
  onOpenPlayer: (playerId: string) => void;
  onOpenPlayers: (team: SeatTeam) => void;
  /** Gets a new string whenever a seat or "+N" changes place, size or people. For ThrowLayer. */
  onLayoutKey: (key: string) => void;
}) {
  const lobby = useGameState((s) => s.currentLobby);
  const ownId = useGameState((s) => s.currentPlayer?.id);
  const reducedSetting = useQuality((s) => s.animations === 'reduced');
  const reduced = !!useReducedMotion() || reducedSetting;

  const phase = lobby?.gamePhase;
  const settings = lobby?.estimationSettings;
  const revealed = phase === 'discussion' || phase === 'reveal';
  const wideCard = settings?.scaleType === 'doubling';
  const { isOffline, isDimmed, bobPaused } = useSeatStatus(revealed);

  const rootRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const measure = useCallback(() => {
    const area = areaRef.current;
    if (!area) return;
    const { clientWidth: width, clientHeight: height } = area;
    setSize((old) => (old.width === width && old.height === height ? old : { width, height }));
  }, []);
  // The observer reports after a paint, so a new screen state is measured here.
  useLayoutEffect(measure, [measure, layoutState]);
  useEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    return () => observer.disconnect();
  }, [measure]);

  const voters = (lobby?.players ?? []).filter(isVoter);
  const byId = new Map(voters.map((p) => [p.id, p]));
  // A string, because every vote brings a new players array and must not plan again.
  const planVoters = JSON.stringify(
    voters.map(({ id, team, seatIndex }): PlanVoter => ({ id, team, seatIndex })),
  );
  const plan = useMemo(
    () => planSeats({ voters: JSON.parse(planVoters) as PlanVoter[], ownId, ...size }),
    [planVoters, ownId, size],
  );
  const flipRanks = useMemo(() => getFlipRanks(plan?.seats ?? []), [plan]);

  const layoutKey = useMemo(
    () => JSON.stringify([plan?.seats ?? [], plan?.more ?? [], wideCard]),
    [plan, wideCard],
  );
  // The callbacks may be new on every render of the screen; seats must not notice.
  const callbacks = useRef({ onOpenPlayer, onOpenPlayers, onLayoutKey });
  useLayoutEffect(() => {
    callbacks.current = { onOpenPlayer, onOpenPlayers, onLayoutKey };
  });
  const openPlayer = useCallback((id: string) => callbacks.current.onOpenPlayer(id), []);
  const openPlayers = useCallback((team: SeatTeam) => callbacks.current.onOpenPlayers(team), []);
  // Before the paint, so throws move together with the seats.
  useLayoutEffect(() => callbacks.current.onLayoutKey(layoutKey), [layoutKey]);

  // React sends no blur for an element it removes, so this still names it then.
  const focused = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (!focused.current || focused.current.isConnected) return;
    focused.current = null;
    if (!document.activeElement || document.activeElement === document.body) {
      rootRef.current?.focus({ preventScroll: true });
    }
  }, [plan]);

  const breaks = revealed ? countBreakVotes(voters.map((p) => p.currentScore)) : 0;
  const labels = TEAMS.flatMap(({ team, label }) => {
    const members = voters.filter((p) => p.team === team);
    if (members.length === 0) return [];
    const count = revealed ? '' : ` ${members.filter(hasVoted).length}/${members.length}`;
    return [
      <span key={team} data-testid="team-label" data-team={team}>{`${label}${count}`}</span>,
    ];
  });
  const breakLine = breaks > 0 && (
    <span key="breaks" data-testid="break-count" className="pst-breaks">
      <span aria-hidden="true"><BreakGlyph /> {`x${breaks}`}</span>
      <span className="sr-only">{`${breaks} ${breaks === 1 ? 'wants' : 'want'} a break`}</span>
    </span>
  );

  const srVoters: TableVoter[] = voters.map((p) => {
    const vote = revealed ? p.currentScore : undefined;
    return {
      id: p.id,
      name: p.name,
      hasVoted: revealed ? vote !== undefined : hasVoted(p),
      isOffline: isOffline(p.id),
      revealedLabel: vote !== undefined ? voteLabel(vote, settings) : undefined,
    };
  });

  const seatCount = plan?.seats.length ?? 0;

  return (
    <div
      ref={rootRef}
      className="pst-table phone-focus"
      data-testid="phone-table"
      data-reduced={reduced}
      // Takes focus when a removed player's seat goes away.
      data-player-list
      tabIndex={-1}
      onFocus={(e) => {
        focused.current = e.target;
      }}
      onBlur={(e) => {
        // When only the window loses focus, the element keeps it.
        if (document.activeElement !== e.target) focused.current = null;
      }}
    >
      <div className="pst-labels">
        {labels[0]}
        {breakLine}
        {labels[1]}
      </div>
      <div ref={areaRef} className="pst-area" data-testid="table-area">
        {lobby && voters.length === 0 && (
          <div className="pst-empty">
            <p className="pst-empty-title">Nobody is at the table yet</p>
            <p>Players sit down when they join as Developers or QA.</p>
          </div>
        )}
        {plan && voters.length > 0 && (
          <div
            aria-hidden="true"
            className="pst-board"
            data-testid="table-board"
            style={{
              left: plan.board.x,
              top: plan.board.y,
              width: plan.board.width,
              height: plan.board.height,
            }}
          />
        )}
        {/* One flat list: a seat that changes team or shape stays the same element. */}
        {plan && TEAMS.flatMap(({ team }) => [
          ...plan.seats.filter((box) => box.team === team).map((box) => {
            const player = byId.get(box.id)!;
            const vote = revealed ? player.currentScore : undefined;
            return (
              <PhoneSeat
                key={`seat-${box.id}`}
                playerId={box.id}
                name={player.name}
                team={team}
                avatarClass={player.avatarClass ?? player.avatar}
                isSelf={box.id === ownId}
                role={
                  lobby?.hostId === box.id ? 'host' : isCoHost(lobby, box.id) ? 'co-host' : undefined
                }
                isOffline={isOffline(box.id)}
                dimmed={isDimmed(box.id)}
                revealed={revealed}
                hasVoted={hasVoted(player)}
                voteLabel={vote !== undefined ? voteLabel(vote, settings) : undefined}
                wideCard={wideCard}
                flipDelayMs={getFlipDelayMs(flipRanks.get(box.id) ?? 0, seatCount)}
                shape={box.shape}
                side={box.side}
                x={box.x}
                y={box.y}
                width={box.width}
                height={box.height}
                bobPaused={bobPaused}
                onOpen={openPlayer}
              />
            );
          }),
          ...plan.more.filter((box) => box.team === team).map((box) => (
            <MoreSeat
              key={`more-${team}`}
              team={team}
              hidden={box.hiddenIds.length}
              voted={box.hiddenIds.filter((id) => hasVoted(byId.get(id)!)).length}
              revealed={revealed}
              shape={box.shape}
              side={box.side}
              x={box.x}
              y={box.y}
              width={box.width}
              height={box.height}
              onOpen={openPlayers}
            />
          )),
        ])}
      </div>
      <SrVoterList voters={srVoters} revealed={revealed} />
    </div>
  );
}
