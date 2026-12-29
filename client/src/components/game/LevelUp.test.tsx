import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAudio } from '@/lib/stores/useAudio';
import { useBossIntro } from '@/lib/stores/useBossIntro';
import { useGameState } from '@/lib/stores/useGameState';
import { useProgression } from '@/lib/stores/useProgression';
import { LEVEL_UP_MS, LevelUpShade, LevelUpTag } from './LevelUp';

const playLevelUp = vi.fn();
const lobby = (extra: object = {}) =>
  useGameState.setState({ currentLobby: { id: 'L1', players: [], gamePhase: 'battle', ...extra } as any });
const levelUp = () =>
  useProgression.getState().handleLevelUp({ playerId: 'p1', oldLevel: 1, newLevel: 2, timestamp: 0 });
const dark = () => screen.getByTestId('level-up-shade').className.includes('lu-shade-on');
const tag = () => screen.queryByTestId('level-up-tag');
const show = () => render(<><LevelUpShade /><LevelUpTag /></>);

describe('level up', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    playLevelUp.mockClear();
    useAudio.setState({ playLevelUp });
    useProgression.setState({ levelUp: null });
    useBossIntro.setState({ openBossId: null, dismissed: new Set() });
    lobby();
  });
  afterEach(() => vi.useRealTimers());

  it('darkens the lair and floats the level over your hero for 2 seconds', () => {
    show();
    expect(dark()).toBe(false);
    expect(tag()).toBeNull();
    act(levelUp);
    expect(dark()).toBe(true);
    expect(tag()!.textContent).toBe('LEVEL UP!Lv 2');
    expect(screen.getByRole('status').textContent).toBe('Level up! You are level 2.');
    expect(playLevelUp).toHaveBeenCalledTimes(1);

    act(() => void vi.advanceTimersByTime(LEVEL_UP_MS - 1));
    expect(tag()).not.toBeNull();
    act(() => void vi.advanceTimersByTime(1));
    expect(tag()).toBeNull();
    expect(dark()).toBe(false);
    expect(useProgression.getState().levelUp).toBeNull();
    expect(LEVEL_UP_MS).toBe(2000);
  });

  it('gives a level gained during another its own sound and full time', () => {
    show();
    act(levelUp);
    act(() => void vi.advanceTimersByTime(1800));
    act(() => useProgression.getState().handleLevelUp({ playerId: 'p1', oldLevel: 2, newLevel: 3, timestamp: 0 }));
    act(() => void vi.advanceTimersByTime(LEVEL_UP_MS - 1));
    expect(tag()!.textContent).toBe('LEVEL UP!Lv 3');
    expect(playLevelUp).toHaveBeenCalledTimes(2);
    act(() => void vi.advanceTimersByTime(1));
    expect(tag()).toBeNull();
  });

  it('waits for the next battle, and for its intro card to close', () => {
    lobby({ gamePhase: 'discussion' });
    show();
    act(levelUp);
    act(() => void vi.advanceTimersByTime(10_000));
    expect(tag()).toBeNull();

    // The battle is there before its card has opened.
    act(() => lobby({ bossIntro: { bossId: 'b2', sprite: 'x' } }));
    expect(tag()).toBeNull();
    act(() => useBossIntro.getState().open('b2', 'x'));
    act(() => void vi.advanceTimersByTime(10_000));
    expect(tag()).toBeNull();
    expect(playLevelUp).not.toHaveBeenCalled();

    act(() => useBossIntro.getState().dismiss('b2'));
    expect(tag()).not.toBeNull();
    expect(playLevelUp).toHaveBeenCalledTimes(1);
  });
});
