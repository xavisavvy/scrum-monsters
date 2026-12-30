import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { useThrowPrefs } from '@/lib/settings/throwPrefs';

const socket = vi.hoisted(() => ({ emit: vi.fn(), isConnected: true }));
const toastError = vi.hoisted(() => vi.fn());

vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector: (s: unknown) => unknown) => selector(socket),
}));
vi.mock('sonner', () => ({ toast: { error: toastError } }));

import { useThrowItems } from './useThrowItems';
import { useThrowStore } from './throwStore';

function seed({ me = {}, sam = {}, lobby = {} }: Record<string, Record<string, unknown>> = {}) {
  const viewer = { id: 'me', name: 'Me', team: 'developers', hasSubmittedScore: true, ...me };
  const target = { id: 's', name: 'Sam', team: 'qa', hasSubmittedScore: true, ...sam };
  useGameState.setState({
    // Never voted here: only the lobby's entry counts.
    currentPlayer: { ...viewer, hasSubmittedScore: false } as any,
    currentLobby: {
      id: 'L1',
      gamePhase: 'battle',
      players: [viewer, target],
      offlinePlayerIds: [],
      ...lobby,
    } as any,
  });
}

const onThrown = vi.fn();
const dismissHint = vi.fn();
const startCooldown = vi.fn();
const realDismiss = useThrowPrefs.getState().dismissHint;
const realStart = useThrowStore.getState().startCooldown;
const items = () => renderHook(() => useThrowItems('s', onThrown)).result;

function expectNothingHappened() {
  expect(socket.emit).not.toHaveBeenCalled();
  expect(startCooldown).not.toHaveBeenCalled();
  expect(dismissHint).not.toHaveBeenCalled();
  expect(onThrown).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  socket.isConnected = true;
  useThrowStore.getState().reset();
  useThrowStore.setState({ startCooldown });
  useThrowPrefs.setState({ dismissHint });
  seed();
});

afterEach(() => {
  useThrowStore.setState({ startCooldown: realStart });
  useThrowPrefs.setState({ dismissHint: realDismiss });
  useThrowStore.getState().reset();
});

describe('useThrowItems', () => {
  it('ready: sends, starts the cooldown, dismisses the hint and reports, each once', () => {
    const result = items();
    expect(result.current).toMatchObject({ targetName: 'Sam', reason: null });
    act(() => result.current!.throwItem('tomato'));
    expect(socket.emit.mock.calls).toEqual([
      ['throw_item', { targetId: 's', throwableId: 'tomato' }],
    ]);
    expect(startCooldown).toHaveBeenCalledTimes(1);
    expect(dismissHint).toHaveBeenCalledTimes(1);
    expect(onThrown).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Throwing is off', { lobby: { estimationSettings: { throwingEnabled: false } } }, {}],
    ['Cards flipping', { lobby: { gamePhase: 'reveal' } }, {}],
    ['Cards flipping', {}, { flipLocked: true }],
    ['Vote to throw', { me: { hasSubmittedScore: false } }, {}],
    ['Away', { lobby: { offlinePlayerIds: ['s'] } }, {}],
    ['Still voting', { sam: { hasSubmittedScore: false } }, {}],
    ['One moment…', {}, { coolingDown: true }],
  ])('"%s": throwing does nothing at all', (reason, patch, store) => {
    seed(patch as Record<string, Record<string, unknown>>);
    useThrowStore.setState(store);
    // Also while disconnected: a greyed item must not complain either.
    socket.isConnected = false;
    const result = items();
    expect(result.current!.reason).toBe(reason);
    act(() => result.current!.throwItem('mug'));
    expectNothingHappened();
    expect(toastError).not.toHaveBeenCalled();
  });

  it('disconnected: says so and does nothing else', () => {
    socket.isConnected = false;
    const result = items();
    act(() => result.current!.throwItem('pie'));
    expect(toastError.mock.calls).toEqual([
      ["Couldn't throw that. Check your connection and try again."],
    ]);
    expectNothingHappened();
  });

  it.each(['me', 's'])('is null when %s is not in the lobby list', (missing) => {
    const lobby = useGameState.getState().currentLobby!;
    useGameState.setState({
      currentLobby: { ...lobby, players: lobby.players.filter((p) => p.id !== missing) },
    });
    expect(items().current).toBeNull();
  });

  it('gives the same reason for a target who opted out', () => {
    // The server never sends this. Even if it leaked, the reason must not show it.
    for (const patch of [{}, { hasSubmittedScore: false }]) {
      seed({ sam: { ...patch, allowThrows: true } });
      const open = items().current!.reason;
      seed({ sam: { ...patch, allowThrows: false } });
      expect(items().current!.reason).toBe(open);
    }
  });
});
