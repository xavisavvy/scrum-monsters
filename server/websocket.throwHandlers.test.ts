/**
 * Throw socket handlers (Phase 58): identity from the socket, silent refusals.
 */
import { describe, expect, it, vi } from 'vitest';
import { handleSetThrowPreference, handleThrowItem, type ThrowHandlerDeps } from './websocket.throwHandlers';
import type { ThrowResult } from './domains/ThrowManager';
import { makeMockSocket } from './test/makeMockSocket';

const DATA = { targetId: 'target-1', throwableId: 'pie' } as const;

function setup(outcome: ThrowResult['outcome'] = 'hit', playerId: string | undefined = 'me') {
  const m = makeMockSocket();
  if (playerId) m.socket.data.playerId = playerId;
  const attempt = vi.fn((): ThrowResult => ({ outcome }));
  const setPreference = vi.fn();
  const deps: ThrowHandlerDeps = { throwManager: { attempt, setPreference } };
  return { ...m, attempt, setPreference, deps };
}

describe('handleThrowItem', () => {
  it('throws as the player on the socket', () => {
    const { socket, attempt, deps } = setup();
    handleThrowItem(socket as never, { ...DATA, throwerId: 'someone-else' } as never, deps);
    expect(attempt).toHaveBeenCalledWith('me', expect.objectContaining(DATA));
  });

  it('answers a miss on the calling socket with the target and item only', () => {
    const { socket, emitted, deps } = setup('miss');
    handleThrowItem(socket as never, DATA, deps);
    expect(emitted).toEqual([{ event: 'simple:throw_missed', data: DATA }]);
    expect(Object.keys(emitted[0].data as object)).toEqual(['targetId', 'throwableId']);
  });

  it.each(['hit', 'blocked', 'ignored'] as const)('emits nothing for %s', (outcome) => {
    const { socket, emitted, deps } = setup(outcome);
    handleThrowItem(socket as never, DATA, deps);
    expect(emitted).toEqual([]);
  });

  it('does nothing, and raises no error, for a socket with no player', () => {
    const { socket, emitted, attempt, deps } = setup('miss', '');
    handleThrowItem(socket as never, DATA, deps);
    expect(attempt).not.toHaveBeenCalled();
    expect(emitted).toEqual([]);
  });
});

describe('handleSetThrowPreference', () => {
  it.each([true, false])('stores allowThrows=%s for the player on the socket, silently', (allowThrows) => {
    const { socket, emitted, setPreference, deps } = setup();
    handleSetThrowPreference(socket as never, { allowThrows }, deps);
    expect(setPreference).toHaveBeenCalledWith('me', allowThrows);
    expect(emitted).toEqual([]);
  });

  it('does nothing for a socket with no player', () => {
    const { socket, emitted, setPreference, deps } = setup('hit', '');
    handleSetThrowPreference(socket as never, { allowThrows: false }, deps);
    expect(setPreference).not.toHaveBeenCalled();
    expect(emitted).toEqual([]);
  });
});
