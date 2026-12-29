import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TeamType } from '@/lib/gameTypes';
import { useShots } from './useShots';

const emit = vi.fn();
const playHit = vi.fn();
const addAttackAnimation = vi.fn();

// A phone held sideways: a 667x375 window with the boss box on the left half.
const isBossHit = (x: number, y: number) => x >= 0 && x <= 333 && y >= 0 && y <= 375;
const toRelay = (x: number, y: number) => ({ x: (x / 667) * 100, y: (y / 375) * 100 });

function mount(team: TeamType = 'developers', gamePhase = 'battle') {
  const player = { id: 'p1', team, avatar: 'warrior' as const };
  return renderHook(() =>
    useShots({ player, gamePhase, emit, playHit, addAttackAnimation, isBossHit, toRelay }),
  );
}

function fire(result: ReturnType<typeof mount>['result'], x: number, targetPlayerId?: string | null) {
  act(() => {
    result.current.shoot({
      start: { x: 100, y: 300 },
      target: { x, y: 150 },
      ...(targetPlayerId === undefined ? {} : { targetPlayerId }),
    });
  });
  return result.current.projectiles[result.current.projectiles.length - 1];
}

const sent = (name: string) => emit.mock.calls.filter(c => c[0] === name);

beforeEach(() => {
  emit.mockClear();
  playHit.mockClear();
  addAttackAnimation.mockClear();
});

describe('useShots', () => {
  it('a landing inside the caller\'s boss box sends attack_boss once', () => {
    const { result } = mount();
    const shot = fire(result, 166);
    expect(sent('attack_boss')).toHaveLength(0);

    act(() => result.current.handleComplete(shot));

    expect(sent('attack_boss')).toHaveLength(1);
    expect(playHit).toHaveBeenCalledTimes(1);
    expect(result.current.projectiles).toEqual([]);
  });

  it('a landing outside it sends nothing', () => {
    const { result } = mount();
    const shot = fire(result, 500);
    act(() => result.current.handleComplete(shot));
    expect(sent('attack_boss')).toHaveLength(0);
    expect(playHit).not.toHaveBeenCalled();
  });

  it('a landing outside the battle phase sends no attack_boss', () => {
    const { result } = mount('developers', 'scoring');
    const shot = fire(result, 166);
    act(() => result.current.handleComplete(shot));
    expect(sent('attack_boss')).toHaveLength(0);
  });

  it('relays the shot with the same payload keys as before', () => {
    const { result } = mount();
    fire(result, 166);
    fire(result, 166, null);

    const [fromTap, fromKey] = sent('player_projectile').map(c => c[1]);
    const keys = ['startX', 'startY', 'targetX', 'targetY', 'emoji'];
    expect(Object.keys(fromTap)).toEqual(keys);
    expect(Object.keys(fromKey)).toEqual([...keys, 'targetPlayerId']);
    expect(fromKey.targetPlayerId).toBeUndefined();
    expect(fromTap).toMatchObject({ startY: 80, targetY: 40, emoji: '⚔️' });
  });

  it('a spectator\'s hit on a player sends attack_player', () => {
    const { result } = mount('spectators');
    const shot = fire(result, 500, 'p2');

    act(() => result.current.handleComplete({ ...shot, targetPlayerId: 'p2' }));

    expect(sent('attack_player')).toEqual([['attack_player', { targetId: 'p2', damage: expect.any(Number) }]]);
    expect(addAttackAnimation).toHaveBeenCalledTimes(1);
    expect(sent('attack_boss')).toHaveLength(0);
  });

  it('keeps one shoot() across renders', () => {
    const { result, rerender } = mount();
    const first = result.current.shoot;
    rerender();
    expect(result.current.shoot).toBe(first);
  });
});
