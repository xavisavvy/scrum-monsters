import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { useBattleEmotes } from './useBattleEmotes';

const net = vi.hoisted(() => {
  const handlers = new Map<string, (data: unknown) => void>();
  return {
    handlers,
    emit: vi.fn(),
    socket: {
      on: (event: string, fn: (data: unknown) => void) => void handlers.set(event, fn),
      off: (event: string) => void handlers.delete(event),
    },
  };
});
vi.mock('@/lib/stores/useWebSocket', () => {
  const api = { socket: net.socket, emit: net.emit };
  const useWebSocket = Object.assign((select: (s: typeof api) => unknown) => select(api), {
    getState: () => api,
  });
  return { useWebSocket };
});

const getOwnPosition = () => ({ x: 120, y: 40 });
const mount = () => renderHook(() => useBattleEmotes({ getOwnPosition }));
const receive = (playerId: string, message: string) =>
  act(() => net.handlers.get('battle_emote')!({ playerId, message, x: 1, y: 2 }));
const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe('useBattleEmotes', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    net.emit.mockClear();
    useGameState.setState({ currentPlayer: { id: 'me' } as never });
  });
  afterEach(() => {
    vi.useRealTimers();
    useGameState.setState({ currentPlayer: null });
  });

  it('shows another player\'s emote for 3.5 seconds', () => {
    const { result } = mount();
    receive('p2', 'hi');
    expect(result.current.emotes.p2).toMatchObject({ message: 'hi', x: 1, y: 2 });
    advance(3499);
    expect(result.current.emotes.p2).toBeDefined();
    advance(1);
    expect(result.current.emotes).toEqual({});
  });

  it('sends your emote from your position and shows it here', () => {
    const { result } = mount();
    act(() => result.current.sendEmote('gg'));
    expect(net.emit).toHaveBeenCalledWith('battle_emote', { message: 'gg', x: 120, y: 40 });
    expect(result.current.emotes.me).toMatchObject({ message: 'gg', x: 120, y: 40 });
    advance(3500);
    expect(result.current.emotes).toEqual({});
  });

  it('sends nothing without a player', () => {
    useGameState.setState({ currentPlayer: null });
    const { result } = mount();
    act(() => result.current.sendEmote('gg'));
    expect(net.emit).not.toHaveBeenCalled();
    expect(result.current.emotes).toEqual({});
  });

  it('gives a second emote its full time', () => {
    const { result } = mount();
    receive('p2', 'first');
    advance(2000);
    receive('p2', 'second');
    expect(vi.getTimerCount()).toBe(1);
    advance(3499);
    expect(result.current.emotes.p2?.message).toBe('second');
    advance(1);
    expect(result.current.emotes).toEqual({});
  });

  it('leaves no timer or listener after unmount', () => {
    const { result, unmount } = mount();
    receive('p2', 'hi');
    act(() => result.current.sendEmote('gg'));
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(net.handlers.size).toBe(0);
  });
});
