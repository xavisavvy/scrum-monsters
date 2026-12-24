import { useEffect, useMemo, useRef, useState } from 'react';
import { useGameState } from '@/lib/stores/useGameState';
import { useCanPerform } from '@/lib/permissions';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { TeamFinalizePanel } from '@/components/game/discussion/TeamFinalizePanel';
import { countBreakVotes, voteLabel } from '@shared/nearestCard';
import { needsTicketPick, type ConsensusTeam } from '@shared/teamConsensus';
import type { Player } from '@shared/gameEvents';
import { TableSeat } from './TableSeat';
import { SpectatorBench, type BenchSpectator } from './SpectatorBench';
import { SrVoterList, type TableVoter } from './SrVoterList';
import { TeamHalfResult } from './TeamHalfResult';
import { ThrowLayer } from './ThrowLayer';
import { selectTeamStatuses } from './finalizePicksStore';
import { useTableLayout } from './useTableLayout';
import {
  getFlipDelayMs,
  getFlipRanks,
  getSeatPosition,
  getTableExtentPct,
  TABLE_TOP_CLEARANCE_PX,
  type SeatPosition,
  type SeatTeam,
} from './tableGeometry';
import './table.css';

const OFFLINE_DIM_MS = 15_000;
const REVEAL_BOB_PAUSE_MS = 1200;
const RESULT_TEAMS: ConsensusTeam[] = ['developers', 'qa'];

interface SeatedPlayer {
  player: Player;
  team: SeatTeam;
  position: SeatPosition;
}

/**
 * Round table (Phase 57: D-01..D-05, D-10, D-14, D-16..D-21). A DOM oval, not
 * R3F. Seats come from server seat indices only (never list order); card
 * values are read only after the reveal.
 */
export function SimpleTable() {
  const lobby = useGameState((s) => s.currentLobby);
  const currentPlayerId = useGameState((s) => s.currentPlayer?.id);
  const canRunRound = useCanPerform('run_round');
  const canManage = useCanPerform('manage_co_hosts');
  const emit = useWebSocket((s) => s.emit);

  const [{ layout, compact }, containerRef] = useTableLayout();

  const players = lobby?.players;
  const offlineIds = lobby?.offlinePlayerIds;
  const phase = lobby?.gamePhase;
  const settings = lobby?.estimationSettings;
  const revealed = phase === 'discussion' || phase === 'reveal';

  // D-24 UI: dim 15 s after a player first shows offline.
  const offlineSince = useRef(new Map<string, number>());
  const [dimTick, setDimTick] = useState(0);
  const offlineKey = (offlineIds ?? []).join(',');
  useEffect(() => {
    const map = offlineSince.current;
    const now = Date.now();
    const ids = new Set(offlineIds ?? []);
    for (const id of Array.from(map.keys())) if (!ids.has(id)) map.delete(id);
    let next = Infinity;
    for (const id of ids) {
      if (!map.has(id)) map.set(id, now);
      const remaining = (map.get(id) as number) + OFFLINE_DIM_MS - now;
      if (remaining > 0) next = Math.min(next, remaining);
    }
    if (next === Infinity) return;
    const t = setTimeout(() => setDimTick((n) => n + 1), next);
    return () => clearTimeout(t);
    // offlineKey stands in for offlineIds identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offlineKey, dimTick]);

  // Pause the seat bob briefly at the reveal and while the tab is hidden.
  const [revealPause, setRevealPause] = useState(false);
  useEffect(() => {
    if (!revealed) return;
    setRevealPause(true);
    const t = setTimeout(() => setRevealPause(false), REVEAL_BOB_PAUSE_MS);
    return () => clearTimeout(t);
  }, [revealed]);
  const [tabHidden, setTabHidden] = useState(
    typeof document !== 'undefined' && document.hidden,
  );
  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  const bobPaused = revealPause || tabHidden;

  const { voters, seated, spectators } = useMemo(() => {
    const all = players ?? [];
    const voterList = all.filter((p) => p.team !== 'spectators');
    const seatedList: SeatedPlayer[] = [];
    for (const player of voterList) {
      if (player.team !== 'developers' && player.team !== 'qa') continue;
      if (typeof player.seatIndex !== 'number') continue;
      seatedList.push({
        player,
        team: player.team,
        position: getSeatPosition(player.seatIndex, player.team, layout, compact),
      });
    }
    return {
      voters: voterList,
      seated: seatedList,
      spectators: all.filter((p) => p.team === 'spectators'),
    };
  }, [players, layout, compact]);

  const flipRanks = useMemo(
    () => getFlipRanks(seated.map((s) => ({ id: s.player.id, x: s.position.x, y: s.position.y }))),
    [seated],
  );

  if (!lobby) return null;

  const isOffline = (id: string) => !!offlineIds?.includes(id);
  const isDimmed = (id: string) => {
    const since = offlineSince.current.get(id);
    return isOffline(id) && since !== undefined && Date.now() - since >= OFFLINE_DIM_MS;
  };

  const benchSpectators: BenchSpectator[] = spectators.map((p) => ({
    id: p.id,
    name: p.name,
    avatarClass: p.avatarClass ?? p.avatar,
    isSelf: p.id === currentPlayerId,
    isOffline: isOffline(p.id),
  }));

  const srVoters: TableVoter[] = voters.map((p) => ({
    id: p.id,
    name: p.name,
    hasVoted: revealed ? p.currentScore !== undefined : !!p.hasSubmittedScore,
    isOffline: isOffline(p.id),
    revealedLabel:
      revealed && p.currentScore !== undefined ? voteLabel(p.currentScore, settings) : undefined,
  }));

  const statuses = selectTeamStatuses(lobby);
  const ticketId = lobby.currentTicket?.id ?? '';
  const breaks = revealed ? countBreakVotes(voters.map((p) => p.currentScore)) : 0;
  const votedCount = voters.filter((p) => p.hasSubmittedScore).length;
  const empty = seated.length === 0 && spectators.length === 0;

  // The box grows (or, on a phone with few players, the oval shrinks) from the
  // tested geometry; the coordinate box keeps its size so no seat moves (D-02).
  const portrait = layout === 'portrait';
  const baseRatio = portrait ? 3 / 5 : compact ? 1.6 : 2;
  const { ovalPct, bottomPct } = getTableExtentPct(
    seated.map((s) => ({ seatIndex: s.player.seatIndex as number, y: s.position.y })),
    layout,
    compact,
  );
  const scale = bottomPct / 100;
  const topClearancePx = TABLE_TOP_CLEARANCE_PX[layout];

  const centre = (
    <>
      {empty ? (
        <>
          <p className="font-bold text-white">Nobody is at the table yet</p>
          <p className="text-xs text-gray-400">
            Players take a seat when they join as Developers or QA. Spectators sit at the
            bar.
          </p>
        </>
      ) : revealed ? (
        breaks > 0 ? (
          <p>{`☕ ${breaks} ${breaks === 1 ? 'wants' : 'want'} a break`}</p>
        ) : null
      ) : (
        <p>{`${votedCount} of ${voters.length} voted`}</p>
      )}
    </>
  );

  return (
    <div className="relative space-y-3" data-testid="simple-table">
      <div ref={containerRef} className={portrait ? 'px-10' : 'px-6'}>
        {
          // The team labels sit above the oval where no seat or card can cover
          // them. The gap is the clearance the geometry test checks seats against.
          <div
            aria-hidden="true"
            className={`flex font-bold uppercase text-gray-300 ${portrait ? 'text-[10px]' : 'text-xs'}`}
            style={portrait ? { marginBottom: 4 } : { marginBottom: topClearancePx }}
            data-testid="table-team-labels"
          >
            <span className="w-1/2 text-center">Developers</span>
            <span className="w-1/2 text-center">QA</span>
          </div>
        }
        {portrait && (
          // The phone oval is too narrow for a centre line between the two
          // card columns, so the count and break line sit above it.
          <div
            className="text-center text-sm text-gray-200"
            style={{ marginBottom: topClearancePx }}
            data-testid="table-centre"
          >
            {centre}
          </div>
        )}
        <div
          className="relative mx-auto"
          style={{
            aspectRatio: String(baseRatio / scale),
            // svh, the small viewport unit: the dynamic one grows when a phone's address bar slides away on
            // scroll, which resized the oval and moved every seat mid-scroll.
            maxHeight: portrait ? `calc(60svh * ${scale})` : undefined,
          }}
        >
          <div
            role="group"
            aria-label="Round table"
            className="absolute left-0 top-0 w-full pointer-events-none"
            style={{ height: `${100 / scale}%` }}
          >
            <div
              aria-hidden="true"
              data-testid="table-oval"
              className="absolute left-0 right-0 top-0 pointer-events-none"
              style={{
                height: `${ovalPct}%`,
                borderRadius: '50%',
                background: '#16213e',
                border: '4px solid #333366',
              }}
            >
              <div
                className="absolute border-2 border-gray-600"
                style={{ inset: 8, borderRadius: '50%' }}
              />
              <div className="absolute top-3 bottom-3 left-1/2 w-px bg-gray-600" />
              {!portrait && (
                <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center text-sm text-gray-200 px-2">
                  {centre}
                </div>
              )}
            </div>
            {seated.map(({ player, team, position }) => {
              const hasValue = revealed && player.currentScore !== undefined;
              return (
                <div key={player.id} data-player-id={player.id} style={{ display: 'contents' }}>
                  <TableSeat
                    playerId={player.id}
                    name={player.name}
                    avatarClass={player.avatarClass ?? player.avatar}
                    isSelf={player.id === currentPlayerId}
                    isOffline={isOffline(player.id)}
                    dimmed={isDimmed(player.id)}
                    cardState={
                      revealed
                        ? hasValue
                          ? 'revealed'
                          : 'empty'
                        : player.hasSubmittedScore
                          ? 'hidden'
                          : 'empty'
                    }
                    cardLabel={
                      hasValue ? voteLabel(player.currentScore as NonNullable<typeof player.currentScore>, settings) : undefined
                    }
                    flipDelayMs={getFlipDelayMs(flipRanks.get(player.id) ?? 0, seated.length)}
                    position={position}
                    layout={layout}
                    compact={compact}
                    canManage={canManage}
                    bobPaused={bobPaused}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {revealed && (
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2">
          {RESULT_TEAMS.map((team) => (
            <TeamHalfResult
              key={team}
              team={team}
              statuses={statuses}
              votes={(players ?? []).filter((p) => p.team === team).map((p) => p.currentScore)}
              settings={settings}
              canFinalize={canRunRound}
              ticketId={ticketId}
            />
          ))}
        </div>
      )}
      {revealed && canRunRound && needsTicketPick(statuses) && (
        <TeamFinalizePanel
          statuses={statuses}
          estimationSettings={settings}
          onFinalize={(picks) => emit('finalize_estimate', picks)}
        />
      )}

      <SpectatorBench spectators={benchSpectators} canManage={canManage} />
      <SrVoterList voters={srVoters} revealed={revealed} />
      {/* Last, so it paints over the seats; it takes no space and no pointer. */}
      <ThrowLayer />
    </div>
  );
}
