import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import type { Boss } from '@/lib/gameTypes';
import { useBossEffects } from './useBossEffects';

const audio = vi.hoisted(() => ({ playExplosion: vi.fn(), fadeOutBossMusicSlowly: vi.fn() }));
vi.mock('@/lib/stores/useAudio', () => ({ useAudio: () => audio }));

const boss = { id: 'b1', name: 'Bug Hydra', currentHealth: 500, maxHealth: 1000, defeated: false } as Boss;
const dead = { ...boss, currentHealth: 0, defeated: true };

const attack = (id: string, kind: 'boss_hit' | 'boss_miss') => ({
  id, kind, playerId: 'p1', damage: 5, timestamp: 0, x: 0, y: 0,
});

const mount = (initial: Boss = boss) =>
  renderHook(({ b }: { b: Boss }) => useBossEffects(b), { initialProps: { b: initial } });

const attacks = (...list: ReturnType<typeof attack>[]) =>
  act(() => useGameState.setState({ attackAnimations: list }));
const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe('useBossEffects', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    audio.playExplosion.mockClear();
    audio.fadeOutBossMusicSlowly.mockClear();
    useGameState.setState({ bossCrit: null, attackAnimations: [] });
  });
  afterEach(() => {
    vi.useRealTimers();
    useGameState.setState({ bossCrit: null, attackAnimations: [] });
  });

  it('plays one explosion and flashes for each new hit', () => {
    const { result, rerender } = mount();
    attacks(attack('h1', 'boss_hit'));
    expect(audio.playExplosion).toHaveBeenCalledTimes(1);
    expect(result.current.isDamaged).toBe(true);
    expect(result.current.hitNumbers.map(h => h.id)).toEqual(['h1']);

    rerender({ b: { ...boss, currentHealth: 400 } });
    attacks(attack('h1', 'boss_hit'));
    expect(audio.playExplosion).toHaveBeenCalledTimes(1);

    advance(300);
    expect(result.current.isDamaged).toBe(false);
    attacks(attack('h1', 'boss_hit'), attack('h2', 'boss_hit'));
    expect(audio.playExplosion).toHaveBeenCalledTimes(2);
  });

  it('is quiet on a miss and keeps the newest 3 misses', () => {
    const { result } = mount();
    attacks(...['m1', 'm2', 'm3', 'm4'].map(id => attack(id, 'boss_miss')));
    expect(audio.playExplosion).not.toHaveBeenCalled();
    expect(result.current.isDamaged).toBe(false);
    expect(result.current.misses.map(m => m.id)).toEqual(['m2', 'm3', 'm4']);
  });

  it('flashes for 500 ms on request', () => {
    const { result } = mount();
    act(() => result.current.flash());
    advance(499);
    expect(result.current.isDamaged).toBe(true);
    advance(1);
    expect(result.current.isDamaged).toBe(false);
    expect(audio.playExplosion).not.toHaveBeenCalled();
  });

  it('plays four explosions and one music fade when the boss is defeated', () => {
    const { result, rerender } = mount();
    rerender({ b: dead });
    expect(result.current.isBossDead).toBe(true);
    expect(result.current.isDeathAnimationActive).toBe(true);
    advance(800);
    rerender({ b: { ...dead } });
    expect(audio.playExplosion).toHaveBeenCalledTimes(4);
    expect(audio.fadeOutBossMusicSlowly).toHaveBeenCalledTimes(1);
    advance(2200);
    expect(result.current.isDeathAnimationActive).toBe(false);
  });

  it('resets when a new boss arrives, ready to die again', () => {
    const { result, rerender } = mount();
    rerender({ b: dead });
    advance(1000);
    rerender({ b: { ...boss, id: 'b2' } });
    expect(result.current.isDeathAnimationActive).toBe(false);
    expect(result.current.isBossDead).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    rerender({ b: { ...dead, id: 'b2' } });
    advance(800);
    expect(audio.playExplosion).toHaveBeenCalledTimes(8);
    expect(audio.fadeOutBossMusicSlowly).toHaveBeenCalledTimes(2);
  });

  it('shows a new crit until cleared, not one that was there at mount', () => {
    useGameState.setState({ bossCrit: { id: 'old', amount: 1 } });
    const { result } = mount();
    expect(result.current.activeCrit).toBeNull();
    act(() => useGameState.setState({ bossCrit: { id: 'new', amount: 9 } }));
    expect(result.current.activeCrit?.amount).toBe(9);
    act(() => result.current.clearCrit());
    expect(result.current.activeCrit).toBeNull();
  });

  it('leaves no timer behind after unmount', () => {
    const { result, rerender, unmount } = mount();
    rerender({ b: dead });
    attacks(attack('h1', 'boss_hit'));
    act(() => result.current.flash());
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
