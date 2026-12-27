import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { claimReviveRefusal, reviveTag, useReviveByTap } from './useReviveByTap';

const { emit, error } = vi.hoisted(() => ({ emit: vi.fn(), error: vi.fn() }));
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector: (s: unknown) => unknown) => selector({ emit }),
}));
vi.mock('sonner', () => ({ toast: { error } }));

const NOW = 1_000_000;
const tag = (over: Partial<Parameters<typeof reviveTag>[0]> = {}) =>
  reviveTag({ viewer: { avatar: 'bard', team: 'developers' }, target: {}, phase: 'battle', now: NOW, ...over });
const fixed = (text: string) => ({ text, canRevive: false, percent: null });

describe('reviveTag', () => {
  it.each(['bard', 'paladin'] as const)('offers Revive to a standing %s', avatar => {
    expect(tag({ viewer: { avatar, team: 'developers' } })).toEqual({ text: 'Revive', canRevive: true, percent: null });
  });

  it.each([
    ['a Warrior', { avatar: 'warrior', team: 'developers' }],
    ['a Cleric', { avatar: 'cleric', team: 'developers' }],
    ['a spectator', { avatar: 'bard', team: 'spectators' }],
    ['a Bard who is down', { avatar: 'bard', team: 'developers', isDowned: true }],
  ] as const)('says Down to %s', (_who, viewer) => {
    expect(tag({ viewer })).toEqual(fixed('Down'));
  });

  it.each(['bard', 'warrior'] as const)('says Healing with the progress to a %s', avatar => {
    expect(tag({ viewer: { avatar }, session: { percent: 40 } })).toEqual({
      text: 'Healing', canRevive: false, percent: 40,
    });
  });

  it.each(['bard', 'paladin', 'warrior'] as const)('says Down to a %s after one revive this fight', avatar => {
    expect(tag({ viewer: { avatar }, target: { revivedBy: 'x' } })).toEqual(fixed('Down'));
  });

  it('says Out once the revive window has passed', () => {
    expect(tag({ target: { reviveEndsAt: NOW } })).toEqual(fixed('Out'));
    expect(tag({ target: { reviveEndsAt: NOW + 1 } }).text).toBe('Revive');
  });

  it.each(['lobby', 'scoring', 'reveal', 'discussion', 'victory', 'game_over'])('is not tappable in %s', phase => {
    expect(tag({ phase }).canRevive).toBe(false);
  });
});

const me = { id: 'me', name: 'Me', avatar: 'bard', team: 'developers' };

function seed() {
  useGameState.setState({
    currentPlayer: me as any,
    revivalSessions: {},
    currentLobby: {
      id: 'L1',
      gamePhase: 'battle',
      players: [me, { id: 'mia', name: 'Mia' }],
      playerCombatStates: {
        me: { hp: 100, maxHp: 100, isDowned: false },
        mia: { hp: 0, maxHp: 100, isDowned: true, reviveEndsAt: Date.now() + 9000 },
      },
    } as any,
  });
}

const mount = () => renderHook(() => useReviveByTap('mia', 'Mia'));
const channel = (reviverId: string) =>
  useGameState.setState({
    revivalSessions: { mia: { reviverId, targetId: 'mia', percent: 0, startedAt: Date.now(), durationMs: 2500 } },
  });

describe('useReviveByTap', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    emit.mockClear();
    error.mockClear();
    seed();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends one revive_start, and nothing for a second tap before an answer', () => {
    const { result } = mount();
    act(() => result.current.revive());
    act(() => result.current.revive());
    expect(emit.mock.calls).toEqual([['revive_start', { targetId: 'mia' }]]);
  });

  it('sends nothing when the tag is not tappable', () => {
    useGameState.setState({ currentPlayer: { ...me, avatar: 'warrior' } as any });
    const { result } = mount();
    act(() => result.current.revive());
    expect(emit).not.toHaveBeenCalled();
  });

  it('says why a tap was refused, waits 3 seconds, then offers Revive again', () => {
    const { result } = mount();
    act(() => result.current.revive());
    let claimed = false;
    act(() => { claimed = claimReviveRefusal('Cannot start revival'); });
    expect(claimed).toBe(true);
    expect(error.mock.calls.map(c => c[0])).toEqual(["Couldn't revive Mia. Try again in a few seconds."]);
    expect(result.current).toMatchObject({ text: 'Down', canRevive: false });
    act(() => { vi.advanceTimersByTime(2999); });
    expect(result.current.text).toBe('Down');
    act(() => { vi.advanceTimersByTime(1); });
    expect(result.current).toMatchObject({ text: 'Revive', canRevive: true });
  });

  it('leaves other errors, unasked and late refusals to show as today', () => {
    const { result } = mount();
    expect(claimReviveRefusal('Cannot start revival')).toBe(false);
    act(() => result.current.revive());
    expect(claimReviveRefusal('Only healer classes can do that.')).toBe(false);
    act(() => { vi.advanceTimersByTime(5001); });
    expect(claimReviveRefusal('Cannot start revival')).toBe(false);
    expect(error).not.toHaveBeenCalled();
  });

  it('claims nothing once your own channel has started', () => {
    const { result } = mount();
    act(() => result.current.revive());
    act(() => channel('me'));
    expect(result.current.text).toBe('Healing');
    expect(claimReviveRefusal('Cannot start revival')).toBe(false);
  });

  it("still claims the refusal when someone else's channel got there first", () => {
    const { result } = mount();
    act(() => result.current.revive());
    act(() => channel('other'));
    act(() => { expect(claimReviveRefusal('Cannot start revival')).toBe(true); });
  });

  it.each(['the screen closes', 'the phase changes'])('clears its timers when %s', when => {
    const { result, unmount } = mount();
    act(() => result.current.revive());
    act(() => { claimReviveRefusal('Cannot start revival'); });
    expect(vi.getTimerCount()).toBe(1);
    if (when === 'the screen closes') unmount();
    else {
      act(() => {
        useGameState.setState(s => ({ currentLobby: { ...s.currentLobby!, gamePhase: 'reveal' } }));
      });
    }
    expect(vi.getTimerCount()).toBe(0);
  });
});
