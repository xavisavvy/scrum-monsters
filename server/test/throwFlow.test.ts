/**
 * Phase 58: throwing through whole Simple games on the real singletons.
 *
 * Covers the session title, the reset between games, class-move blocks and the
 * promise that a throw changes nothing but what people see.
 */
// The harness must be the first initialiser of the ClientEventEmitter singleton.
import { createEstimationHarness, type EstimationHarness } from './estimationHarness';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { handleStartBattle, handleSubmitScore, handleProceedNextLevel } from '../websocket.handlers';
import { handleThrowItem } from '../websocket.throwHandlers';
import { setGameStateIO, gameState } from '../gameState';
import {
  classMasteryManager,
  eventBus,
  progressionManager,
  statsTracker,
  throwManager,
} from '../domains/index';
import type { Server as SocketIOServer } from 'socket.io';

let h: EstimationHarness;

function build(): void {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse('2026-03-01T12:00:00.000Z'));
  // Class moves are chance; 0.99 never blocks. Tests that want a block restub.
  vi.spyOn(Math, 'random').mockReturnValue(0.99);
  setGameStateIO({ to: () => ({ emit: () => true }) } as unknown as SocketIOServer);
  h = createEstimationHarness({
    host: { name: 'Host', team: 'spectators' },
    players: [
      { name: 'Ana', team: 'developers' },
      { name: 'Bo', team: 'developers' },
      { name: 'Cy', team: 'spectators' },
    ],
    ticketCount: 3,
    estimationSettings: { autoAdvance: true },
    gameMode: 'simple',
  });
}

afterEach(() => {
  h?.dispose();
  vi.clearAllTimers();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const startGame = () => handleStartBattle(h.socketFor(h.hostId).socket as never, h.deps);
const nextTicket = () => handleProceedNextLevel(h.socketFor(h.hostId).socket as never, h.deps);

function vote(...names: string[]): void {
  vi.advanceTimersByTime(1500);
  for (const name of names) {
    handleSubmitScore(h.socketFor(h.ids[name]).socket as never, { score: 5 }, h.deps);
  }
}

/** Reveal and let the auto-advance countdown close the ticket. */
function closeTicket(): void {
  expect(h.deps.estimationManager.forceReveal(h.hostId)).toEqual({ ok: true });
  vi.advanceTimersByTime(10_000);
}

/** Throw and return what the thrower's own socket was sent. */
function throwItem(from: string, to: string) {
  const { socket, emitted } = h.socketFor(h.ids[from]);
  handleThrowItem(socket as never, { targetId: h.ids[to], throwableId: 'tomato' }, { throwManager });
  return emitted;
}

const wireOf = (event: string) => h.wire.filter((w) => w.event === event).map((w) => w.payload as Record<string, unknown>);
const thrown = () => wireOf('simple:item_thrown');
const lastTitle = () => wireOf('stats:session_summary').at(-1)?.throwTitle;
const pastCooldown = () => vi.advanceTimersByTime(2000);

describe('throwing through a Simple game', () => {
  it('names the most-hit player at the end and starts the next game from zero', () => {
    build();
    startGame();
    for (let ticket = 0; ticket < 3; ticket++) {
      if (ticket > 0) nextTicket();
      vote('Ana', 'Bo');
      throwItem('Host', 'Ana');
      throwItem('Cy', 'Ana');
      pastCooldown();
      throwItem('Host', 'Bo');
      closeTicket();
    }
    expect(h.lobby.gamePhase).toBe('victory');
    expect(thrown()).toHaveLength(9);
    expect(lastTitle()).toEqual({ names: ['Ana'], count: 6 });

    gameState.returnToLobby(h.hostId);
    startGame();
    vote('Ana', 'Bo');
    // The unlock count restarted too: a first ticket never blocks, even on the lowest roll.
    vi.mocked(Math.random).mockReturnValue(0);
    throwItem('Cy', 'Bo');
    expect(thrown().at(-1)).toMatchObject({ targetId: h.ids.Bo, outcome: 'hit' });
    vi.mocked(Math.random).mockReturnValue(0.99);
    closeTicket();
    for (let ticket = 1; ticket < 3; ticket++) {
      nextTicket();
      vote('Ana', 'Bo');
      closeTicket();
    }
    expect(h.lobby.gamePhase).toBe('victory');
    expect(lastTitle()).toEqual({ names: ['Bo'], count: 1 });
  });

  it('sends no summary, and so no title, when the session ends early', () => {
    build();
    startGame();
    vote('Ana', 'Bo');
    throwItem('Cy', 'Ana');
    expect(thrown()).toHaveLength(1);

    expect(gameState.abandonQuest(h.hostId)).toBeTruthy();
    vi.advanceTimersByTime(60_000);

    expect(h.lobby.gamePhase).toBe('lobby');
    expect(wireOf('stats:session_summary')).toEqual([]);
  });

  it("blocks with the target's class move after three tickets", () => {
    build();
    h.lobby.players.find((p) => p.id === h.ids.Ana)!.avatarClass = 'bard';
    startGame();
    vote('Ana', 'Bo');
    closeTicket();
    nextTicket();
    vote('Ana', 'Bo');
    closeTicket();
    nextTicket();
    vote('Ana', 'Bo');
    vi.mocked(Math.random).mockReturnValue(0);

    expect(throwItem('Cy', 'Ana')).toEqual([]);

    expect(thrown()).toHaveLength(1);
    expect(thrown()[0]).toMatchObject({ targetId: h.ids.Ana, outcome: 'blocked', blockerClass: 'bard' });
  });

  it('changes no XP, stats or combat state, and fires no other event', () => {
    build();
    startGame();
    vote('Ana', 'Bo');
    closeTicket();
    nextTicket();
    vote('Ana', 'Bo');

    const state = () =>
      JSON.stringify({
        lobby: h.lobby,
        stats: statsTracker.getAllSessionSummaries(h.lobby.id),
        xp: Object.values(h.ids).map((id) => [
          progressionManager.getPlayerXP(h.lobby.id, id),
          classMasteryManager.getAllMasteryData(h.lobby.id, id),
        ]),
      });
    const before = state();
    expect(progressionManager.getPlayerXP(h.lobby.id, h.ids.Ana)).toBeGreaterThan(0);

    const emit = vi.spyOn(eventBus, 'emit');
    const fired: string[] = [];
    const wireStart = h.wire.length;
    for (let i = 0; i < 5; i++) {
      for (const [from, to] of [['Host', 'Ana'], ['Cy', 'Bo']]) {
        emit.mockClear();
        throwItem(from, to);
        fired.push(...emit.mock.calls.map((call) => call[0]));
      }
      pastCooldown();
    }

    expect(fired).toEqual(Array(10).fill('simple:item_thrown'));
    expect(h.wire.slice(wireStart).filter((w) => w.event !== 'simple:item_thrown')).toEqual([]);
    expect(state()).toBe(before);
  });

  it('lets an unvoted spectator throw, and ignores a throw at a spectator', () => {
    build();
    startGame();
    vote('Ana');

    expect(throwItem('Cy', 'Ana')).toEqual([]);
    expect(thrown()).toEqual([expect.objectContaining({ fromId: h.ids.Cy, targetId: h.ids.Ana, outcome: 'hit' })]);

    pastCooldown();
    expect(throwItem('Ana', 'Cy')).toEqual([]);
    expect(thrown()).toHaveLength(1);
  });
});
