import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useCopyFeedback, COPY_FEEDBACK_MS } from './useCopyFeedback';

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
}

describe('useCopyFeedback', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
    else delete (navigator as any).clipboard;
  });

  it('copies, flags copied, then reverts after 2000ms', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });
    const { result } = renderHook(() => useCopyFeedback());

    await act(async () => {
      await result.current.copy('x');
    });
    expect(writeText).toHaveBeenCalledWith('x');
    expect(result.current.copied).toBe(true);

    act(() => {
      vi.advanceTimersByTime(COPY_FEEDBACK_MS - 1);
    });
    expect(result.current.copied).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.copied).toBe(false);
  });

  it('a second copy restarts the window', async () => {
    setClipboard({ writeText: vi.fn().mockResolvedValue(undefined) });
    const { result } = renderHook(() => useCopyFeedback());
    await act(async () => {
      await result.current.copy('a');
    });
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    await act(async () => {
      await result.current.copy('b');
    });
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(result.current.copied).toBe(true);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current.copied).toBe(false);
  });

  it('clears its timer on unmount', async () => {
    setClipboard({ writeText: vi.fn().mockResolvedValue(undefined) });
    const { result, unmount } = renderHook(() => useCopyFeedback());
    await act(async () => {
      await result.current.copy('x');
    });
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('sets failed when writeText rejects', async () => {
    const err = new Error('denied');
    setClipboard({ writeText: vi.fn().mockRejectedValue(err) });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = renderHook(() => useCopyFeedback());
    await act(async () => {
      await result.current.copy('x');
    });
    expect(result.current.failed).toBe(true);
    expect(result.current.copied).toBe(false);
    expect(spy.mock.calls[0][0]).toBe('Failed to copy to clipboard:');
  });

  it('sets failed without throwing when clipboard is unavailable', async () => {
    setClipboard(undefined);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = renderHook(() => useCopyFeedback());
    await act(async () => {
      await result.current.copy('x');
    });
    expect(result.current.failed).toBe(true);
  });

  it('a successful copy after a failure resets failed', async () => {
    const writeText = vi.fn().mockRejectedValueOnce(new Error('no')).mockResolvedValue(undefined);
    setClipboard({ writeText });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = renderHook(() => useCopyFeedback());
    await act(async () => {
      await result.current.copy('x');
    });
    expect(result.current.failed).toBe(true);
    await act(async () => {
      await result.current.copy('x');
    });
    expect(result.current.failed).toBe(false);
    expect(result.current.copied).toBe(true);
  });
});
