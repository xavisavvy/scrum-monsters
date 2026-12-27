import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import type { AvatarClass } from '@/lib/gameTypes';
import { isSpecialSilenced, useSpecialAttack } from './useSpecialAttack';

const emit = vi.fn();
const playHit = vi.fn();

function mount(avatar: AvatarClass, findReviveTarget?: () => { id: string } | null) {
  useGameState.setState({ currentPlayer: { id: 'p1', avatar } as never });
  return renderHook(() => useSpecialAttack({ avatar, emit, playHit, findReviveTarget }));
}

function silence() {
  useGameState.getState().applyEffect('p1', {
    effectType: 'silenced', value: 0, durationMs: 5000, remainingMs: 5000,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  emit.mockClear();
  playHit.mockClear();
  useGameState.setState({ activeEffects: {} });
});

afterEach(() => {
  useGameState.setState({ activeEffects: {} });
  vi.useRealTimers();
});

describe('useSpecialAttack', () => {
  it('a Cleric heals the party', () => {
    const { result } = mount('cleric');
    act(() => result.current.use());
    expect(emit.mock.calls).toEqual([['heal_party']]);
    expect(playHit).toHaveBeenCalledTimes(1);
  });

  it('a silenced Cleric does nothing and starts no cooldown', () => {
    const { result } = mount('cleric');
    silence();
    expect(isSpecialSilenced('cleric')).toBe(true);
    act(() => result.current.use());
    expect(emit).not.toHaveBeenCalled();
    expect(playHit).not.toHaveBeenCalled();
    expect(result.current.cooldownMs).toBe(0);
  });

  it('a silenced Warrior still attacks', () => {
    const { result } = mount('warrior');
    silence();
    act(() => result.current.use());
    expect(emit.mock.calls).toEqual([['attack_boss', { damage: 32 }]]);
  });

  it('a Bard with a target revives', () => {
    const { result } = mount('bard', () => ({ id: 'p2' }));
    act(() => result.current.use());
    expect(emit.mock.calls).toEqual([['revive_start', { targetId: 'p2' }]]);
  });

  it('a Bard without findReviveTarget attacks', () => {
    const { result } = mount('bard');
    act(() => result.current.use());
    expect(emit.mock.calls).toEqual([['attack_boss', { damage: 20 }]]);
  });

  it('the cooldown lasts 5 seconds and blocks use until it ends', () => {
    const { result } = mount('warrior');
    act(() => {
      result.current.use();
      result.current.use();
    });
    expect(emit).toHaveBeenCalledTimes(1);
    expect(result.current.cooldownMs).toBe(5000);

    act(() => { vi.advanceTimersByTime(4900); });
    expect(result.current.cooldownMs).toBe(100);
    act(() => result.current.use());
    expect(emit).toHaveBeenCalledTimes(1);

    act(() => { vi.advanceTimersByTime(100); });
    expect(result.current.cooldownMs).toBe(0);
    act(() => result.current.use());
    expect(emit).toHaveBeenCalledTimes(2);
  });

  it('clears the cooldown timer on unmount', () => {
    const { result, unmount } = mount('warrior');
    act(() => result.current.use());
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
