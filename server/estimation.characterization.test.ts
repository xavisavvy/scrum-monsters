/**
 * Estimation round-lifecycle characterization suite (Phase 53-02, D-04).
 *
 * Pins today's behaviour of the voting round BEFORE the estimation refactor
 * (plans 05-12): timeouts on ticket 1 and ticket 2+, proceed_next_level end to
 * end, stale timers, the D-20 completion rules, and joiner/leaver/switch
 * behaviour (D-15..D-19, ESTM-06).
 *
 * Rules for everyone who touches this file:
 *  - Behaviour that is broken today and fixed later is written as `it.fails`
 *    with a "flips in 53-NN" comment naming the plan that fixes it.
 *  - Flip `it.fails` to `it` in the SAME commit as the fix. Never weaken an
 *    assertion to make a case pass.
 *
 * Flip map:
 *  - 53-06: ticket-2 timeout, stale ticket-1 timer, D-14 re-arm, D-13 timer setting
 *  - 53-07: all-connected-voted, D-18 leave/switch recheck, D-19 vote cleared on switch
 *  - 53-10: D-16 discussion joiner cannot vote
 *
 * Everything is driven through the harness handlers; no private reach-in.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
// The harness must be imported first: it initialises the ClientEventEmitter singleton.
import { createEstimationHarness, type EstimationHarness } from './test/estimationHarness';
import {
  handleStartBattle,
  handleSubmitScore,
  handleProceedNextLevel,
  handleForceReveal,
  handleFinalizeEstimate,
  handleReconnectWithToken,
  type HandlerDeps,
} from './websocket.handlers';
import { gameState, setGameStateIO } from './gameState';
import { combatManager, estimationManager, sessionManager } from './domains/index';
import type { Lobby } from '../shared/gameEvents';

const T0 = new Date('2026-12-12T12:00:00Z');
const MIN = 60_000;

type Team = 'developers' | 'qa' | 'spectators';

function setup(opts?: {
  host?: Team;
  players?: Array<{ name: string; team: Team }>;
  ticketCount?: number;
}): EstimationHarness {
  return createEstimationHarness({
    host: { name: 'Host', team: opts?.host ?? 'developers' },
    players: opts?.players ?? [
      { name: 'Dev1', team: 'developers' },
      { name: 'Dev2', team: 'developers' },
      { name: 'Qa1', team: 'qa' },
    ],
    ticketCount: opts?.ticketCount ?? 2,
  });
}

// Boss attack loops start on the first vote and would down every player within
// the 3 minutes these cases advance (game_over), masking the round logic under
// test. Stop them after each step; combat is not what this suite characterizes.
const start = (h: EstimationHarness) => {
  handleStartBattle(h.socketFor(h.hostId).socket as never, h.deps);
  combatManager.stopAttackLoops(h.lobby.id);
};
const vote = (h: EstimationHarness, name: string, score: number | '?' = 5) => {
  handleSubmitScore(h.socketFor(h.ids[name]).socket as never, { score }, h.deps);
  combatManager.stopAttackLoops(h.lobby.id);
};
const forceReveal = (h: EstimationHarness) =>
  handleForceReveal(h.socketFor(h.hostId).socket as never, h.deps);
const proceed = (h: EstimationHarness) => {
  handleProceedNextLevel(h.socketFor(h.hostId).socket as never, h.deps);
  combatManager.stopAttackLoops(h.lobby.id);
};
// Phase 63 D-04/D-10: finalize now carries per-team picks. Every voter in these
// scenarios voted 5, so every team agrees and an empty pick set closes the ticket.
const finalize = (h: EstimationHarness, picks: { developers?: number; qa?: number } = {}) =>
  handleFinalizeEstimate(h.socketFor(h.hostId).socket as never, picks, { estimationManager });
const player = (h: EstimationHarness, name: string) =>
  h.lobby.players.find((p) => p.id === h.ids[name]);
const phase = (h: EstimationHarness) => h.lobby.gamePhase;

/** Flush deferred work so cases stay valid when plan 07 makes the recheck a microtask. */
async function flush(): Promise<void> {
  await Promise.resolve();
  vi.advanceTimersByTime(100);
}

describe('estimation characterization (53-02)', () => {
  let h: EstimationHarness;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    // The timeout reveal cascade no-ops without an io; the wire itself is
    // captured by the harness's ClientEventEmitter, so any truthy io works.
    setGameStateIO({} as never);
  });

  afterEach(() => {
    h?.dispose();
    setGameStateIO(undefined as never);
    vi.useRealTimers();
  });

  describe('round lifecycle (timeouts, proceed)', () => {
    it('ticket 1: unfinished vote with at least one vote reveals at 3 min', () => {
      h = setup();
      start(h);
      vote(h, 'Dev1');
      vi.advanceTimersByTime(3 * MIN - 1);
      expect(phase(h)).toBe('battle');
      vi.advanceTimersByTime(2);
      expect(phase(h)).toBe('discussion');
    });

    it('proceed_next_level end to end', () => {
      h = setup();
      start(h);
      for (const n of ['Host', 'Dev1', 'Dev2', 'Qa1']) vote(h, n, 5);
      expect(phase(h)).toBe('discussion');
      finalize(h);
      expect(phase(h)).toBe('next_level');

      vi.advanceTimersByTime(20_000);
      const before = h.wire.length;
      proceed(h);

      expect(phase(h)).toBe('battle');
      expect(h.lobby.currentTicket?.id).toBe('t2');
      for (const p of h.lobby.players) {
        expect(p.hasSubmittedScore).toBe(false);
        expect(p.currentScore).toBeUndefined();
      }
      expect(h.lobby.votingStartedAt).toBe(Date.now());

      const events = h.wire.slice(before).map((w) => w.event);
      const iPhase = events.indexOf('session:phase_changed');
      const iReset = events.indexOf('session:game_reset');
      const iAdvanced = events.indexOf('session:ticket_advanced');
      expect(iPhase).toBeGreaterThanOrEqual(0);
      expect(iReset).toBeGreaterThan(iPhase);
      expect(iAdvanced).toBeGreaterThan(iReset);
      const phaseEvt = h.wire.slice(before)[iPhase].payload as { oldPhase: string; newPhase: string };
      expect(phaseEvt.oldPhase).toBe('next_level');
      expect(phaseEvt.newPhase).toBe('battle');
    });

    // D-22 (53-11): every ticket counts the spectator damage/heal modifier from its own start
    it('resets the battle clock and modifier on every ticket', () => {
      h = setup();
      start(h);
      expect(h.lobby.battleStartTime).toBe(T0.getTime());
      expect(h.lobby.battleModifier).toBe(0);
      for (const n of ['Host', 'Dev1', 'Dev2', 'Qa1']) vote(h, n, 5);
      finalize(h);
      h.lobby.battleModifier = 7;
      vi.advanceTimersByTime(20_000);
      proceed(h);
      expect(phase(h)).toBe('battle');
      expect(h.lobby.battleStartTime).toBe(Date.now());
      expect(h.lobby.battleModifier).toBe(0);
    });

    // fixed in 53-06 (D-07 beginRound arms the timer for every ticket)
    it('ticket 2: unfinished vote reveals at 3 min', () => {
      h = setup();
      start(h);
      for (const n of ['Host', 'Dev1', 'Dev2', 'Qa1']) vote(h, n, 5);
      finalize(h);
      proceed(h);
      expect(phase(h)).toBe('battle');
      vote(h, 'Dev1');
      vi.advanceTimersByTime(3 * MIN + 10);
      expect(phase(h)).toBe('discussion');
    });

    // fixed in 53-06 (per-ticket timer is cleared on reveal/force reveal)
    it('stale ticket-1 timer never reveals ticket 2', () => {
      h = setup();
      start(h);
      vote(h, 'Dev1', 5);
      vi.advanceTimersByTime(10_000);
      forceReveal(h);
      expect(phase(h)).toBe('discussion');
      finalize(h);
      expect(phase(h)).toBe('next_level');
      vi.advanceTimersByTime(10_000);
      proceed(h);
      vote(h, 'Dev1', 5);
      // t0 + 3 min + 10 ms: the ticket-1 timer would fire here
      vi.advanceTimersByTime(3 * MIN + 10 - 20_000);
      expect(phase(h)).toBe('battle');
    });

    // fixed in 53-06 (D-14 re-arm instead of silently dropping the timer)
    it('no-vote timeout re-arms and stays in voting (D-14)', () => {
      h = setup();
      start(h);
      vi.advanceTimersByTime(3 * MIN + 10);
      expect(phase(h)).toBe('battle');
      vote(h, 'Dev1');
      vi.advanceTimersByTime(3 * MIN);
      expect(phase(h)).toBe('discussion');
    });

    it('D-11: a reconnect snapshot carries lobby.currentTimer', async () => {
      h = createEstimationHarness({
        host: { name: 'Host', team: 'developers' },
        players: [{ name: 'Dev1', team: 'developers' }],
        timerSettings: { enabled: true, durationMinutes: 2 },
      });
      start(h);
      const dev1 = h.ids.Dev1;
      const disconnect = sessionManager.handlePlayerDisconnect(dev1);
      expect(disconnect).not.toBeNull();
      const m = h.socketFor(dev1);
      const deps = {
        gameState,
        io: { to: () => ({ emit: () => true }) },
        sessionManager,
        progressionManager: {},
        classMasteryManager: {},
        registerPlayerUserId: () => undefined,
        itemManager: { getInventory: () => new Map() },
        abilityManager: { getActiveCooldowns: () => [] },
        activeConnections: { value: 0 },
        disconnectReasons: new Map(),
      } as unknown as HandlerDeps;
      await handleReconnectWithToken(
        m.socket as never,
        { reconnectToken: disconnect!.reconnectToken },
        deps,
      );
      const sync = m.emitted.find((e) => e.event === 'lobby_sync');
      expect(sync).toBeDefined();
      const wireLobby = (sync!.data as { lobby: Lobby }).lobby;
      expect(wireLobby.currentTimer).toEqual({
        startedAt: T0.getTime(),
        durationMs: 2 * MIN,
        isActive: true,
      });
    });

    // fixed in 53-06 (D-13 timer settings read when each ticket's timer is armed)
    it('timer setting changed mid-ticket applies from the next ticket (D-13)', () => {
      h = setup();
      h.lobby.timerSettings = { enabled: true, durationMinutes: 1 } as never;
      start(h);
      sessionManager.updateTimerSettings(h.hostId, { enabled: true, durationMinutes: 5 } as never);
      vote(h, 'Dev1');
      vi.advanceTimersByTime(1 * MIN + 10);
      expect(phase(h)).toBe('discussion');
      finalize(h);
      proceed(h);
      vote(h, 'Dev1');
      vi.advanceTimersByTime(4 * MIN);
      expect(phase(h)).toBe('battle');
      vi.advanceTimersByTime(1 * MIN + 20);
      expect(phase(h)).toBe('discussion');
    });
  });

  describe('completion rules (D-20)', () => {
    it('all voters voting reveals', () => {
      h = setup({ players: [{ name: 'Dev1', team: 'developers' }, { name: 'Dev2', team: 'developers' }] });
      start(h);
      vote(h, 'Host');
      vote(h, 'Dev1');
      expect(phase(h)).toBe('battle');
      vote(h, 'Dev2');
      expect(phase(h)).toBe('discussion');
    });

    it('spectators never count', () => {
      h = setup({
        host: 'spectators',
        players: [{ name: 'Dev1', team: 'developers' }, { name: 'Dev2', team: 'developers' }],
      });
      start(h);
      vote(h, 'Dev1');
      expect(phase(h)).toBe('battle');
      vote(h, 'Dev2');
      expect(phase(h)).toBe('discussion');
    });

    it('75% before 30 s does not reveal', () => {
      h = setup();
      start(h);
      vi.advanceTimersByTime(10_000);
      vote(h, 'Host');
      vote(h, 'Dev1');
      vote(h, 'Dev2');
      expect(phase(h)).toBe('battle');
    });

    it('75% after 30 s reveals', () => {
      h = setup();
      start(h);
      vote(h, 'Host');
      vote(h, 'Dev1');
      vi.advanceTimersByTime(31_000);
      vote(h, 'Dev2');
      expect(phase(h)).toBe('discussion');
    });

    it('50% after 30 s does not reveal', () => {
      h = setup({ players: [{ name: 'Dev1', team: 'developers' }] });
      start(h);
      vi.advanceTimersByTime(31_000);
      vote(h, 'Host');
      expect(phase(h)).toBe('battle');
    });

    // fixed in 53-07 (all connected voters having voted completes the round)
    it('all connected voters voted reveals when another voter is disconnected', () => {
      h = setup({
        players: [{ name: 'Dev1', team: 'developers' }, { name: 'Dev2', team: 'developers' }],
      });
      start(h);
      sessionManager.handlePlayerDisconnect(h.ids['Dev2']);
      vote(h, 'Host');
      vote(h, 'Dev1');
      expect(phase(h)).toBe('discussion');
    });
  });

  describe('joiners, leavers, switches (D-15..D-19, ESTM-06)', () => {
    it('ESTM-06: join during battle with 0 votes keeps the phase', async () => {
      h = setup();
      start(h);
      h.join('Late');
      expect(phase(h)).toBe('battle');
      await flush();
      vi.advanceTimersByTime(MIN);
      expect(phase(h)).toBe('battle');
    });

    it('ESTM-06: join after one vote keeps the phase', async () => {
      h = setup();
      start(h);
      vote(h, 'Dev1');
      h.join('Late');
      expect(phase(h)).toBe('battle');
      await Promise.resolve();
      expect(phase(h)).toBe('battle');
    });

    it('D-15: a joiner during voting can vote and counts toward everyone voted', () => {
      h = setup({ players: [{ name: 'Dev1', team: 'developers' }] });
      start(h);
      vote(h, 'Dev1');
      h.join('Late');
      vote(h, 'Host');
      expect(phase(h)).toBe('battle');
      vote(h, 'Late');
      expect(phase(h)).toBe('discussion');
    });

    it('ESTM-06: stale-name rejoin with every other voter done keeps the phase', async () => {
      h = setup({
        players: [{ name: 'Dev1', team: 'developers' }, { name: 'Dev2', team: 'developers' }],
      });
      start(h);
      vote(h, 'Host');
      vote(h, 'Dev1');
      sessionManager.handlePlayerDisconnect(h.ids['Dev2']);
      h.join('Dev2');
      await Promise.resolve();
      vi.advanceTimersByTime(100);
      expect(phase(h)).toBe('battle');
    });

    // fixed in 53-07 (D-18 leaving rechecks completion)
    it('D-18: a leaver completing the vote reveals', async () => {
      h = setup({
        players: [{ name: 'Dev1', team: 'developers' }, { name: 'Dev2', team: 'developers' }],
      });
      start(h);
      vote(h, 'Host');
      vote(h, 'Dev1');
      sessionManager.removePlayer(h.ids['Dev2']);
      await flush();
      expect(phase(h)).toBe('discussion');
    });

    // fixed in 53-07 (D-18 team switch rechecks completion)
    it('D-18: a switch to spectators completing the vote reveals', async () => {
      h = setup({
        players: [{ name: 'Dev1', team: 'developers' }, { name: 'Dev2', team: 'developers' }],
      });
      start(h);
      vote(h, 'Host');
      vote(h, 'Dev1');
      h.setTeam(h.ids['Dev2'], 'spectators');
      await flush();
      expect(phase(h)).toBe('discussion');
    });

    // fixed in 53-07 (D-19 vote cleared when a voter switches to spectators)
    it('D-19: a switched-away voter loses their vote and is absent from the reveal', async () => {
      h = setup({
        players: [{ name: 'Dev1', team: 'developers' }, { name: 'Dev2', team: 'developers' }],
      });
      start(h);
      vote(h, 'Dev1', 5);
      h.setTeam(h.ids['Dev1'], 'spectators');
      expect(player(h, 'Dev1')?.currentScore).toBeUndefined();
      expect(player(h, 'Dev1')?.hasSubmittedScore).toBe(false);
      vote(h, 'Host', 3);
      vote(h, 'Dev2', 3);
      await flush();
      expect(phase(h)).toBe('discussion');
      const revealed = h.wire
        .filter((w) => w.event === 'estimation:votes_revealed')
        .map((w) => JSON.stringify(w.payload))
        .join('');
      expect(revealed).not.toContain(h.ids['Dev1']);
    });

    // fixed in 53-10 (D-16 discussion joiner cannot vote; manager owns the call)
    it('D-16: a discussion joiner vote is rejected and does not change consensus', () => {
      h = setup({ players: [{ name: 'Dev1', team: 'developers' }] });
      start(h);
      vote(h, 'Host', 5);
      vote(h, 'Dev1', 5);
      expect(phase(h)).toBe('discussion');
      const late = h.join('Late');
      const result = discussionVote(late, 8);
      expect(result).toBeNull();
      expect(player(h, 'Late')?.currentScore).toBeUndefined();
    });
  });

  function discussionVote(playerId: string, score: number | '?') {
    const r = estimationManager.updateDiscussionVote(playerId, score);
    return r.ok ? r.lobby : null;
  }
});
