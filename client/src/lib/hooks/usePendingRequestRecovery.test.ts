import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const { toastError, listeners, fakeSocket } = vi.hoisted(() => {
  const listeners = new Map<string, Set<(data: unknown) => void>>();
  const fakeSocket = {
    on: vi.fn((event: string, fn: (data: unknown) => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(fn);
    }),
    off: vi.fn((event: string, fn: (data: unknown) => void) => {
      listeners.get(event)?.delete(fn);
    }),
  };
  return { toastError: vi.fn(), listeners, fakeSocket };
});

vi.mock('sonner', () => ({ toast: { error: toastError } }));
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: () => ({ socket: fakeSocket }),
}));

import {
  NO_RESPONSE_MESSAGE,
  PENDING_REQUEST_TIMEOUT_MS,
  usePendingRequestRecovery,
} from './usePendingRequestRecovery';

function serverSends(event: string, data: unknown) {
  for (const fn of [...(listeners.get(event) ?? [])]) fn(data);
}

describe('usePendingRequestRecovery', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    listeners.clear();
    toastError.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('does nothing while no request is pending', () => {
    const reset = vi.fn();
    renderHook(() => usePendingRequestRecovery(false, reset));

    act(() => {
      serverSends('game_error', { message: 'Lobby not found' });
      vi.advanceTimersByTime(PENDING_REQUEST_TIMEOUT_MS * 2);
    });

    expect(reset).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });

  it('unlocks the form and shows the reason when the server rejects the join', () => {
    const reset = vi.fn();
    renderHook(() => usePendingRequestRecovery(true, reset));

    act(() => serverSends('game_error', { message: 'Lobby not found' }));

    expect(reset).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledWith('Lobby not found', expect.anything());
  });

  it('unlocks the form when the server never answers', () => {
    const reset = vi.fn();
    renderHook(() => usePendingRequestRecovery(true, reset));

    act(() => vi.advanceTimersByTime(PENDING_REQUEST_TIMEOUT_MS - 1));
    expect(reset).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(1));
    expect(reset).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledWith(NO_RESPONSE_MESSAGE, expect.anything());
  });

  it('stops listening once the request is no longer pending', () => {
    const reset = vi.fn();
    const { rerender } = renderHook(({ pending }) => usePendingRequestRecovery(pending, reset), {
      initialProps: { pending: true },
    });

    rerender({ pending: false });
    act(() => {
      serverSends('game_error', { message: 'late error' });
      vi.advanceTimersByTime(PENDING_REQUEST_TIMEOUT_MS * 2);
    });

    expect(reset).not.toHaveBeenCalled();
    expect(listeners.get('game_error')?.size ?? 0).toBe(0);
  });

  it('stops listening when the screen unmounts after a successful join', () => {
    const reset = vi.fn();
    const { unmount } = renderHook(() => usePendingRequestRecovery(true, reset));

    unmount();
    act(() => vi.advanceTimersByTime(PENDING_REQUEST_TIMEOUT_MS * 2));

    expect(reset).not.toHaveBeenCalled();
    expect(listeners.get('game_error')?.size ?? 0).toBe(0);
  });
});
