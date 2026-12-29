import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useIncomingShots } from './useIncomingShots';

const emit = vi.fn();
const playHit = vi.fn();
const addAttackAnimation = vi.fn();
const handlers = new Map<string, (data: unknown) => void>();
const socket = {
  on: vi.fn((event: string, fn: (data: unknown) => void) => { handlers.set(event, fn); }),
  off: vi.fn((event: string) => { handlers.delete(event); }),
};

function mount(center: { x: number; y: number } | null = { x: 100, y: 200 }) {
  return renderHook(() => useIncomingShots({
    socket: socket as never,
    playerId: 'p1',
    emit,
    playHit,
    addAttackAnimation,
    // Inline on purpose: a new callback on every render must not re-register a listener.
    ownCenter: () => center,
    fromWorldPercent: (x, y) => ({ x: x * 10, y: y * 10 }),
    heroCenter: id => (id === 'p2' ? { x: 7, y: 8 } : null),
  }));
}

function receive(event: string, data: unknown) {
  act(() => { handlers.get(event)!(data); });
}

const ringShot = (id: string) => ({
  id, startX: 50, startY: 40, targetX: 10, targetY: 20, emoji: '🔥',
});

const relayed = (playerId: string, extra: object = {}) => ({
  playerId, projectileId: `shot-${playerId}`, emoji: '💫',
  startX: 1, startY: 2, targetX: 3, targetY: 4, ...extra,
});

beforeEach(() => {
  handlers.clear();
  vi.clearAllMocks();
});

describe('useIncomingShots', () => {
  it('draws a ring attack on this screen', () => {
    const { result } = mount();
    receive('boss_ring_attack', { projectiles: [ringShot('r1')] });
    expect(result.current.bossProjectiles).toMatchObject([
      { id: 'r1', startX: 500, startY: 400, targetX: 100, targetY: 200 },
    ]);
  });

  it.each([[299, 1], [301, 0]])('a boss shot landing %spx away hits %s time(s)', (distance, hits) => {
    const { result } = mount();
    receive('boss_ring_attack', { projectiles: [ringShot('r1')] });
    const shot = { ...result.current.bossProjectiles[0], targetX: 100 + distance, targetY: 200 };

    act(() => result.current.handleBossComplete(shot));

    expect(result.current.bossProjectiles).toEqual([]);
    expect(playHit).toHaveBeenCalledTimes(hits);
    expect(addAttackAnimation).toHaveBeenCalledTimes(hits);
    expect(emit.mock.calls).toEqual(
      hits ? [['boss_damage_player', { playerId: 'p1', damage: expect.any(Number) }]] : [],
    );
  });

  it('one ring hurts at most once, the next ring again', () => {
    const { result } = mount();
    for (const ring of ['a', 'b']) {
      receive('boss_ring_attack', { projectiles: [ringShot(`${ring}1`), ringShot(`${ring}2`)] });
      const shots = result.current.bossProjectiles;
      act(() => shots.forEach(result.current.handleBossComplete));
    }
    expect(emit).toHaveBeenCalledTimes(2);
  });

  it('never hits someone without a centre', () => {
    const { result } = mount(null);
    receive('boss_ring_attack', { projectiles: [ringShot('r1')] });
    act(() => result.current.handleBossComplete(result.current.bossProjectiles[0]));
    expect(result.current.bossProjectiles).toEqual([]);
    expect(emit).not.toHaveBeenCalled();
  });

  it('ignores your own relayed shot', () => {
    const { result } = mount();
    receive('player_projectile_fired', relayed('p1'));
    expect(result.current.otherProjectiles).toEqual([]);
  });

  it('starts a relayed shot at the drawn hero, else at the relayed point', () => {
    const { result } = mount();
    receive('player_projectile_fired', relayed('p2'));
    receive('player_projectile_fired', relayed('p3', { targetPlayerId: 'p2' }));
    expect(result.current.otherProjectiles).toMatchObject([
      { startX: 7, startY: 8, targetX: 30, targetY: 40 },
      { startX: 10, startY: 20, targetX: 7, targetY: 8 },
    ]);

    act(() => result.current.handleOtherComplete(result.current.otherProjectiles[0]));
    expect(result.current.otherProjectiles).toHaveLength(1);
  });

  it('registers each listener once and removes it on unmount', () => {
    const { rerender, unmount } = mount();
    rerender();
    expect(socket.on.mock.calls.map(c => c[0])).toEqual(['boss_ring_attack', 'player_projectile_fired']);

    unmount();

    expect(socket.off.mock.calls).toEqual(socket.on.mock.calls);
    expect(handlers.size).toBe(0);
  });
});
