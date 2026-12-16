/**
 * Phase 53-03: consensus / reward / wire-order / combat characterization.
 *
 * Pins today's behavior of the estimation round through the real handlers and
 * real singletons (see server/test/estimationHarness.ts) BEFORE the refactor.
 * Rules for later plans:
 *  - Every case here must keep passing after each plan.
 *  - A case written with vitest's fails modifier pins behavior that a later plan changes
 *    on purpose. The plan that owns the change flips it to a plain `it` in the
 *    SAME commit as the fix. Never weaken an assertion to make it pass.
 *  - Dependencies change in one place: buildEstimationDeps() in the harness
 *    and the local `finalize()` helper below.
 *
 * Covers D-04 / D-06 / ESTM-03 (exactly-once consensus rewards on all three
 * reveal paths), the reveal wire order, ESTM-05 (spectator host finalize),
 * D-21 (combat after reveal) and D-23 (force reveal with zero votes).
 */
// The harness must be the first initialiser of the ClientEventEmitter singleton.
import { createEstimationHarness, type EstimationHarness } from './test/estimationHarness';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  handleStartBattle,
  handleSubmitScore,
  handleForceReveal,
  handleFinalizeEstimate,
} from './websocket.handlers';
import { setGameStateIO } from './gameState';
import { combatManager, eventBus, statsTracker } from './domains/index';
import type { Server as SocketIOServer } from 'socket.io';

const T0 = Date.parse('2026-03-01T12:00:00.000Z');
const VOTING_TIMEOUT_MS = 3 * 60 * 1000;

type Path = 'submit' | 'timeout' | 'force';
type Vote = number | '?';
type Names = 'Host' | 'Dev1' | 'Dev2' | 'Qa1';

const PATHS: Path[] = ['submit', 'timeout', 'force'];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let h: EstimationHarness;
let captured: Array<{ event: string; payload: Record<string, unknown> }> = [];
let unsubscribe: Array<() => void> = [];

const BUS_EVENTS = [
  'estimation:full_consensus_reached',
  'estimation:discussion_ended',
  'progression:xp_awarded',
  'class_mastery:xp_awarded',
  'combo:consensus_ultimate',
  'combat:countdown_started',
  'combat:countdown_complete',
  'combat:team_attack',
  'combat:boss_defeated',
  'combat:player_damaged',
  'combat:minion_attack',
  'combat:modifier_updated',
  'combat:boss_telegraph',
] as const;

/** Attach listeners for this lobby only; every subscription is removed in teardown. */
function startCapture(lobbyId: string): void {
  captured = [];
  unsubscribe = [];
  const bus = eventBus as unknown as {
    on: (e: string, fn: (p: Record<string, unknown>) => void) => void;
    off: (e: string, fn: (p: Record<string, unknown>) => void) => void;
  };
  for (const event of BUS_EVENTS) {
    const fn = (payload: Record<string, unknown>) => {
      if (payload.lobbyId === lobbyId) captured.push({ event, payload });
    };
    bus.on(event, fn);
    unsubscribe.push(() => bus.off(event, fn));
  }
}

const count = (event: string, from = 0): number =>
  captured.slice(from).filter((c) => c.event === event).length;
const payloadsOf = (event: string, from = 0) =>
  captured.slice(from).filter((c) => c.event === event).map((c) => c.payload);

function submit(name: Names, score: Vote): void {
  handleSubmitScore(h.socketFor(h.ids[name]).socket as never, { score }, h.deps);
}

/** Wire entries relevant to the reveal order: votes_revealed and battle->discussion. */
function revealWire(): Array<{ event: string; team?: string; oldPhase?: string; newPhase?: string }> {
  return h.wire
    .filter((w) => {
      if (w.event === 'estimation:votes_revealed') return true;
      const p = w.payload as { oldPhase?: string; newPhase?: string };
      return w.event === 'session:phase_changed' && p.oldPhase === 'battle' && p.newPhase === 'discussion';
    })
    .map((w) => {
      const p = w.payload as { team?: string; oldPhase?: string; newPhase?: string };
      return w.event === 'estimation:votes_revealed'
        ? { event: w.event, team: p.team }
        : { event: w.event, oldPhase: p.oldPhase, newPhase: p.newPhase };
    });
}

/**
 * Cast `votes` and drive the round to reveal through `path`.
 * submit: the last vote reveals (needs every non-spectator to vote).
 * timeout: advance past the 3-minute voting timeout.
 * force: host force_reveal.
 */
function revealVia(path: Path, votes: Partial<Record<Names, Vote>>): void {
  vi.advanceTimersByTime(1000);
  for (const name of Object.keys(votes) as Names[]) submit(name, votes[name] as Vote);
  if (path === 'submit') return;
  if (path === 'timeout') {
    // Three minutes of live boss attacks would down the whole party (game_over)
    // before the timeout fires. Quiet the loops for the wait only; this suite
    // pins reveal behavior, and stopAttackLoops is idempotent and emits nothing.
    combatManager.stopAttackLoops(h.lobby.id);
    // votingStartedAt is T0; the timeout fires at T0 + 3 min.
    vi.advanceTimersByTime(VOTING_TIMEOUT_MS - 1000 + 10);
    return;
  }
  handleForceReveal(h.socketFor(h.hostId).socket as never, h.deps);
}

/** Votes that reach reveal on each path. submit needs all three voters. */
function consensusVotes(path: Path): Partial<Record<Names, Vote>> {
  return path === 'submit' ? { Host: 5, Dev1: 5, Qa1: 5 } : { Dev1: 5, Qa1: 5 };
}
function splitVotes(path: Path): Partial<Record<Names, Vote>> {
  return path === 'submit' ? { Host: 3, Dev1: 5, Qa1: 3 } : { Host: 3, Dev1: 5 };
}

// Phase 63 D-10: finalize carries per-team picks instead of one estimate.
function finalize(harness: EstimationHarness, playerId: string, picks: { developers?: number; qa?: number }) {
  const m = harness.socketFor(playerId);
  handleFinalizeEstimate(m.socket as never, picks, { estimationManager: harness.deps.estimationManager as never });
  return m;
}

const gameErrors = (m: { emitted: Array<{ event: string; data: unknown }> }) =>
  m.emitted.filter((e) => e.event === 'game_error');

function build(opts: { hostTeam?: 'developers' | 'spectators'; autoAdvance?: boolean; ticketCount?: number } = {}): void {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  // The 3-minute timeout cascade only runs when gameState has an io.
  setGameStateIO({ to: () => ({ emit: () => true }) } as unknown as SocketIOServer);
  const isSpectatorHost = opts.hostTeam === 'spectators';
  h = createEstimationHarness({
    host: { name: 'Host', team: opts.hostTeam ?? 'developers' },
    players: isSpectatorHost
      ? [
          { name: 'Dev1', team: 'developers' },
          { name: 'Dev2', team: 'developers' },
        ]
      : [
          { name: 'Dev1', team: 'developers' },
          { name: 'Qa1', team: 'qa' },
        ],
    ticketCount: opts.ticketCount ?? 2,
    ...(opts.autoAdvance !== undefined ? { estimationSettings: { autoAdvance: opts.autoAdvance } } : {}),
  });
  startCapture(h.lobby.id);
  handleStartBattle(h.socketFor(h.hostId).socket as never, h.deps);
  expect(h.lobby.gamePhase).toBe('battle');
}

afterEach(() => {
  for (const off of unsubscribe) off();
  unsubscribe = [];
  h?.dispose();
  vi.clearAllTimers();
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// Task 1: exactly-once rewards and wire order on the three reveal paths
// ---------------------------------------------------------------------------

describe.each(PATHS)('consensus reveal via %s (D-04 / D-06 / ESTM-03)', (path) => {
  beforeEach(() => build());

  it('emits estimation:full_consensus_reached exactly once with voterIds and votingStartedAt', () => {
    revealVia(path, consensusVotes(path));
    expect(h.lobby.gamePhase).toBe('discussion');
    const expectedVoters =
      path === 'submit' ? [h.ids.Host, h.ids.Dev1, h.ids.Qa1] : [h.ids.Dev1, h.ids.Qa1];
    expect(payloadsOf('estimation:full_consensus_reached')).toEqual([
      {
        lobbyId: h.lobby.id,
        ticketId: 't1',
        voterIds: expectedVoters,
        votingStartedAt: T0,
      },
    ]);
  });

  it('every reward subscriber observes the consensus exactly once per voter', () => {
    revealVia(path, consensusVotes(path));
    const voters =
      path === 'submit' ? [h.ids.Host, h.ids.Dev1, h.ids.Qa1] : [h.ids.Dev1, h.ids.Qa1];

    const xp = payloadsOf('progression:xp_awarded')
      .filter((p) => p.source === 'consensus')
      .map((p) => p.playerId as string);
    expect([...xp].sort()).toEqual([...voters].sort());

    const classXp = payloadsOf('class_mastery:xp_awarded')
      .filter((p) => p.source === 'consensus')
      .map((p) => p.playerId as string);
    expect([...classXp].sort()).toEqual([...voters].sort());

    // Combo guard (lobby:ticket) lets the ultimate fire once per ticket.
    expect(count('combo:consensus_ultimate')).toBe(1);

    for (const id of voters) {
      expect(statsTracker.getSessionSummary(h.lobby.id, id)?.consensusCount).toBe(1);
    }
    if (path !== 'submit') {
      // Host did not vote on the timeout / force paths: no consensus credit.
      expect(statsTracker.getSessionSummary(h.lobby.id, h.ids.Host)?.consensusCount ?? 0).toBe(0);
    }

    expect(count('combat:countdown_started')).toBe(1);
  });

  it('pins the reveal wire order: votes_revealed per team, then one battle->discussion', () => {
    revealVia(path, consensusVotes(path));
    expect(revealWire()).toEqual([
      { event: 'estimation:votes_revealed', team: 'developers' },
      { event: 'estimation:votes_revealed', team: 'qa' },
      { event: 'session:phase_changed', oldPhase: 'battle', newPhase: 'discussion' },
    ]);
  });

  it('split vote: no consensus event, wire order unchanged', () => {
    revealVia(path, splitVotes(path));
    expect(h.lobby.gamePhase).toBe('discussion');
    expect(count('estimation:full_consensus_reached')).toBe(0);
    expect(count('combat:countdown_started')).toBe(0);
    expect(revealWire()).toEqual([
      { event: 'estimation:votes_revealed', team: 'developers' },
      { event: 'estimation:votes_revealed', team: 'qa' },
      { event: 'session:phase_changed', oldPhase: 'battle', newPhase: 'discussion' },
    ]);
  });
});

// ---------------------------------------------------------------------------
// Task 2: ESTM-05 spectator host, combat after reveal (D-21), force reveal (D-23)
// ---------------------------------------------------------------------------

describe('ESTM-05 spectator host', () => {
  beforeEach(() => build({ hostTeam: 'spectators' }));

  function revealAllQuestionMarks(): void {
    vi.advanceTimersByTime(1000);
    submit('Dev1', '?');
    submit('Dev2', '?');
    expect(h.lobby.gamePhase).toBe('discussion' as never);
  }

  it('host finalizes a deck value after an all-"?" round and the lobby leaves discussion', () => {
    revealAllQuestionMarks();
    expect(count('estimation:full_consensus_reached')).toBe(0);

    const m = finalize(h, h.hostId, { developers: 3 }); // Phase 63 D-09: deck pick for the all-'?' team

    expect(gameErrors(m)).toHaveLength(0);
    expect(h.lobby.gamePhase).toBe('next_level');
    expect(payloadsOf('estimation:discussion_ended')).toEqual([
      { lobbyId: h.lobby.id, reason: 'host_finalized', finalEstimate: 3 },
    ]);
    expect(h.lobby.completedTickets[0].storyPoints).toBe(3);
  });

  it('rejects an estimate that is not on the deck and stays in discussion', () => {
    revealAllQuestionMarks();
    const m = finalize(h, h.hostId, { developers: 7 });
    expect(gameErrors(m)).toEqual([
      { event: 'game_error', data: { message: 'Pick a value from the estimation deck.' } },
    ]);
    expect(h.lobby.gamePhase).toBe('discussion');
    expect(count('estimation:discussion_ended')).toBe(0);
  });
});

describe('combat after reveal (D-21)', () => {
  const COMBAT_AFTER_REVEAL = [
    'combat:player_damaged',
    'combat:minion_attack',
    'combat:modifier_updated',
    'combat:boss_telegraph',
  ];

  beforeEach(() => build({ autoAdvance: true }));

  // Fixed in 53-05: reveal stops boss/minion/modifier loops (CombatManager.stopAttackLoops).
  it('stops boss, minion and modifier events once a split vote reveals', () => {
    vi.advanceTimersByTime(5000);
    submit('Host', 3);
    submit('Dev1', 5);
    submit('Qa1', 3);
    expect(h.lobby.gamePhase).toBe('discussion');
    const afterReveal = captured.length;

    vi.advanceTimersByTime(60_000);

    const late = captured.slice(afterReveal).filter((c) => COMBAT_AFTER_REVEAL.includes(c.event));
    expect(late).toEqual([]);
  });

  it('unanimous vote starts the consensus countdown and it completes with the team attack', () => {
    vi.advanceTimersByTime(1000);
    submit('Host', 5);
    submit('Dev1', 5);
    submit('Qa1', 5);
    expect(count('combat:countdown_started')).toBe(1);

    vi.advanceTimersByTime(15_000);

    expect(count('combat:countdown_complete')).toBe(1);
    expect(count('combat:team_attack')).toBe(1);
  });
});

describe('force reveal with zero votes (D-23)', () => {
  beforeEach(() => build());

  // Fixed in 53-05: force_reveal with nobody voted is rejected with a game_error.
  it('rejects the force reveal and stays in battle', () => {
    const m = h.socketFor(h.hostId);
    handleForceReveal(m.socket as never, h.deps);
    expect(h.lobby.gamePhase).toBe('battle');
    expect(gameErrors(m).length).toBeGreaterThan(0);
  });
});

describe('SC-1 / D-17: agreement at reveal waits for the team attack, then closes (gap closure)', () => {
  it('lands the team attack on the current ticket first, then auto-closes with rewards exactly once', () => {
    build({ autoAdvance: true });
    vi.advanceTimersByTime(1000);
    submit('Host', 5);
    submit('Dev1', 5);
    submit('Qa1', 8);

    expect(count('combat:countdown_started')).toBe(1);
    expect(count('estimation:full_consensus_reached')).toBe(1);
    expect(h.lobby.consensusCountdown?.isActive).not.toBe(true);

    vi.advanceTimersByTime(10_000);
    expect(h.lobby.gamePhase).toBe('discussion');
    expect(count('combat:team_attack')).toBe(0);
    expect(count('estimation:discussion_ended')).toBe(0);

    vi.advanceTimersByTime(1_000);
    expect(count('combat:team_attack')).toBe(1);
    expect(h.lobby.gamePhase).toBe('discussion');
    expect(h.lobby.completedTickets).toHaveLength(0);
    expect(h.lobby.consensusCountdown?.isActive).toBe(true);

    vi.advanceTimersByTime(5_000);
    expect(h.lobby.gamePhase).toBe('next_level');
    expect(h.lobby.completedTickets[0].storyPoints).toBe(13);
    expect(payloadsOf('estimation:discussion_ended')).toEqual([
      { lobbyId: h.lobby.id, reason: 'consensus', finalEstimate: 13 },
    ]);
    expect(captured.findIndex((c) => c.event === 'combat:team_attack')).toBeLessThan(
      captured.findIndex((c) => c.event === 'estimation:discussion_ended'),
    );

    vi.advanceTimersByTime(30_000);
    expect(count('combat:team_attack')).toBe(1);
    expect(count('estimation:discussion_ended')).toBe(1);
    expect(count('estimation:full_consensus_reached')).toBe(1);
    expect(count('combat:countdown_started')).toBe(1);
  });

  it('autoAdvance off: the attack lands and the lobby stays in discussion', () => {
    build();
    vi.advanceTimersByTime(1000);
    submit('Host', 5);
    submit('Dev1', 5);
    submit('Qa1', 8);
    vi.advanceTimersByTime(45_000);
    expect(count('combat:team_attack')).toBe(1);
    expect(h.lobby.gamePhase).toBe('discussion');
    expect(count('estimation:discussion_ended')).toBe(0);
  });
});
