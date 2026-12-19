/**
 * Phase 56-08: Simple game mode end to end through the real singletons.
 *
 * Proves SC2 (no boss, no CombatState, no combat/combo/boss wire events and no
 * combat timers in a multi-ticket Simple run), SC3 (only 'vote' / 'consensus'
 * rewards, vote stats still persisted), D-24 (per-player voting speed) and the
 * Pitfall 2 stale-combat cleanup when switching from Battle to Simple.
 */
// The harness must be the first initialiser of the ClientEventEmitter singleton.
import { createEstimationHarness, type EstimationHarness } from './estimationHarness';
import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  handleStartBattle,
  handleSubmitScore,
  handleProceedNextLevel,
  handleUpdateGameMode,
} from '../websocket.handlers';
import { setGameStateIO, gameState } from '../gameState';
import { combatManager, eventBus, registerPlayerUserId, sessionManager } from '../domains/index';
import { storage } from '../storage';
import type { Server as SocketIOServer } from 'socket.io';

const T0 = Date.parse('2026-03-01T12:00:00.000Z');

type Captured = { event: string; payload: Record<string, unknown> };

let h: EstimationHarness;
let captured: Captured[] = [];
let unsubscribe: Array<() => void> = [];

const BUS_EVENTS = [
  'progression:xp_awarded',
  'class_mastery:xp_awarded',
  'estimation:discussion_ended',
  'stats:session_complete',
] as const;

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

const payloadsOf = (event: string) => captured.filter((c) => c.event === event).map((c) => c.payload);

const submit = (name: string, score: number) =>
  handleSubmitScore(h.socketFor(h.ids[name]).socket as never, { score }, h.deps);
const startRound = () => handleStartBattle(h.socketFor(h.hostId).socket as never, h.deps);
const proceed = () => handleProceedNextLevel(h.socketFor(h.hostId).socket as never, h.deps);

const forbiddenWire = () =>
  h.wire.filter((w) => /^(combat:|combo:|boss_)/.test(w.event));

function build(gameMode?: 'simple' | 'battle'): void {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  setGameStateIO({ to: () => ({ emit: () => true }) } as unknown as SocketIOServer);
  h = createEstimationHarness({
    host: { name: 'Host', team: 'spectators' },
    players: [
      { name: 'Ana', team: 'developers' },
      { name: 'Bo', team: 'developers' },
    ],
    ticketCount: 3,
    estimationSettings: { autoAdvance: true },
    ...(gameMode ? { gameMode } : {}),
  });
  startCapture(h.lobby.id);
}

function expectNoCombat(): void {
  expect(h.lobby.boss).toBeUndefined();
  expect(combatManager.getCombatState(h.lobby.id)).toBeUndefined();
}

/**
 * Drive one full Simple round: start (or proceed), Ana votes after 1500 ms,
 * re-votes after 1000 ms more (must not add a sample), Bo votes, then the
 * auto-advance countdown elapses.
 */
function playSimpleRound(first: boolean, score = 5): void {
  if (first) startRound();
  else proceed();
  expect(h.lobby.gamePhase).toBe('battle');
  expectNoCombat();
  vi.advanceTimersByTime(1500);
  submit('Ana', score);
  vi.advanceTimersByTime(1000);
  submit('Ana', score);
  submit('Bo', score);
  // Phase 57 D-22: a completed Simple round waits for the host to reveal.
  expect(h.lobby.gamePhase).toBe('battle');
  expect(h.deps.estimationManager.forceReveal(h.hostId)).toEqual({ ok: true });
  expect(h.lobby.gamePhase).toBe('discussion');
  expectNoCombat();
  // Auto-advance countdown (5 s default) elapses.
  vi.advanceTimersByTime(10_000);
}

function playSimpleGame(): void {
  playSimpleRound(true);
  expect(h.lobby.gamePhase).toBe('next_level');
  playSimpleRound(false);
  expect(h.lobby.gamePhase).toBe('next_level');
  playSimpleRound(false);
}

afterEach(() => {
  for (const off of unsubscribe) off();
  unsubscribe = [];
  h?.dispose();
  vi.clearAllTimers();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Simple mode: multi-ticket run without combat (SC2)', () => {
  it('votes through 3 tickets to victory with no boss, no CombatState and no combat wire events', () => {
    build('simple');
    expect(h.lobby.gameMode).toBe('simple');
    playSimpleGame();

    expect(h.lobby.gamePhase).toBe('victory');
    expect(h.lobby.completedTickets).toHaveLength(3);
    expectNoCombat();
    expect(payloadsOf('estimation:discussion_ended')).toHaveLength(3);
    expect(forbiddenWire()).toEqual([]);
    const started = h.wire.filter((w) => w.event === 'battle_started');
    for (const w of started) {
      expect((w.payload as { boss?: unknown }).boss).toBeUndefined();
    }
  });

  it('produces no combat events when 10 minutes of fake time pass afterwards (no combat timers)', () => {
    build('simple');
    playSimpleGame();
    const before = h.wire.length;
    vi.advanceTimersByTime(10 * 60_000);
    const late = h.wire.slice(before).filter((w) => /^(combat:|combo:|boss_)/.test(w.event));
    expect(late).toEqual([]);
    expectNoCombat();
  });
});

describe('Simple mode: rewards and stats (SC3 / SIMPLE-08 / D-22 / D-24)', () => {
  it('awards only vote and consensus XP, never boss_damage or revival', () => {
    build('simple');
    playSimpleGame();
    const xp = [...payloadsOf('progression:xp_awarded'), ...payloadsOf('class_mastery:xp_awarded')];
    expect(xp.length).toBeGreaterThan(0);
    const sources = new Set(xp.map((p) => p.source));
    for (const s of sources) expect(['vote', 'consensus']).toContain(s);
    expect(sources.has('boss_damage')).toBe(false);
    expect(sources.has('revival')).toBe(false);
    expect(payloadsOf('progression:xp_awarded').some((p) => p.source === 'vote')).toBe(true);
    expect(payloadsOf('progression:xp_awarded').some((p) => p.source === 'consensus')).toBe(true);
    expect(payloadsOf('class_mastery:xp_awarded').some((p) => p.source === 'vote')).toBe(true);
    expect(payloadsOf('class_mastery:xp_awarded').some((p) => p.source === 'consensus')).toBe(true);
  });

  it('session summary counts votes and consensus with zero combat stats, and persists totalVotes', () => {
    build('simple');
    const spy = vi.spyOn(storage, 'incrementUserStat').mockResolvedValue(undefined as never);
    registerPlayerUserId(h.ids.Ana, 560801);
    playSimpleGame();

    const complete = payloadsOf('stats:session_complete');
    expect(complete.length).toBeGreaterThan(0);
    const summaries = complete[complete.length - 1].summaries as Record<string, Record<string, number>>;
    const ana = summaries[h.ids.Ana];
    expect(ana.totalVotes).toBeGreaterThanOrEqual(3);
    expect(ana.consensusCount).toBeGreaterThanOrEqual(1);
    expect(ana.totalDamageDealt).toBe(0);
    expect(ana.bossesDefeated).toBe(0);
    expect(ana.revives).toBe(0);
    expect(ana.deaths).toBe(0);

    const stats = spy.mock.calls.map((c) => c[1]);
    expect(stats).toContain('totalVotes');
    expect(stats).not.toContain('bossesDefeated');
    expect(stats).not.toContain('totalDamageDealt');
  });

  it('records each voter average voting speed from the round start to the first vote (D-24)', () => {
    build('simple');
    playSimpleGame();
    const complete = payloadsOf('stats:session_complete');
    const summaries = complete[complete.length - 1].summaries as Record<string, Record<string, number>>;
    expect(summaries[h.ids.Ana].averageVotingSpeedMs).toBe(1500);
    expect(summaries[h.ids.Bo].averageVotingSpeedMs).toBe(2500);
    const host = summaries[h.hostId];
    expect(host?.averageVotingSpeedMs ?? 0).toBe(0);
  });
});

describe('Battle to Simple switch (Pitfall 2) and Battle regression', () => {
  it('wipes stale combat when the host switches to Simple and starts no combat afterwards', () => {
    build('battle');
    startRound();
    expect(combatManager.getCombatState(h.lobby.id)).toBeDefined();

    gameState.abandonQuest(h.hostId);
    expect(h.lobby.gamePhase).toBe('lobby');

    const wireBefore = h.wire.length;
    handleUpdateGameMode(
      h.socketFor(h.hostId).socket as never,
      { gameMode: 'simple' },
      {
        sessionManager,
        combatManager,
        emitFineGrained: h.deps.emitFineGrained,
      },
    );
    expect(h.lobby.gameMode).toBe('simple');
    expect(combatManager.getCombatState(h.lobby.id)).toBeUndefined();

    startRound();
    expect(h.lobby.gamePhase).toBe('battle');
    expectNoCombat();
    vi.advanceTimersByTime(1500);
    submit('Ana', 3);
    submit('Bo', 3);
    expect(h.deps.estimationManager.forceReveal(h.hostId)).toEqual({ ok: true });
    expect(h.lobby.gamePhase).toBe('discussion');
    expectNoCombat();
    vi.advanceTimersByTime(60_000);
    expect(h.wire.slice(wireBefore).filter((w) => /^(combat:|combo:|boss_)/.test(w.event))).toEqual([]);
  });

  it('regression: a Battle lobby still creates a boss and a CombatState', () => {
    build();
    expect(h.lobby.gameMode ?? 'battle').toBe('battle');
    startRound();
    expect(h.lobby.boss).toBeDefined();
    expect(combatManager.getCombatState(h.lobby.id)).toBeDefined();
  });
});
