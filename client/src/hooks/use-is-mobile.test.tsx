import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useIsMobile, MOBILE_QUERY } from './use-is-mobile';

function stubMatchMedia(matches: boolean) {
  const listeners = new Set<() => void>();
  const mql = {
    matches,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  };
  const matchMedia = vi.fn((_query: string) => mql);
  vi.stubGlobal('matchMedia', matchMedia);
  return {
    matchMedia,
    listeners,
    change(next: boolean) {
      mql.matches = next;
      listeners.forEach(listener => listener());
    },
  };
}

/** Render the hook, keeping the value of every render. */
function record() {
  const values: boolean[] = [];
  const view = renderHook(() => {
    const value = useIsMobile();
    values.push(value);
    return value;
  });
  return { values, ...view };
}

describe('useIsMobile', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('knows a phone on the very first render', () => {
    const media = stubMatchMedia(true);
    const { values } = record();
    expect(values[0]).toBe(true);
    expect(values).not.toContain(false);
    expect(media.matchMedia).toHaveBeenCalledWith(MOBILE_QUERY);
  });

  it('is false on every render when the query does not match', () => {
    stubMatchMedia(false);
    const { values } = record();
    expect(values).not.toContain(true);
  });

  it('follows a change of the query', () => {
    const media = stubMatchMedia(true);
    const { result } = record();
    act(() => media.change(false));
    expect(result.current).toBe(false);
    act(() => media.change(true));
    expect(result.current).toBe(true);
  });

  it('removes its listener on unmount', () => {
    const media = stubMatchMedia(true);
    const { unmount } = record();
    expect(media.listeners.size).toBe(1);
    unmount();
    expect(media.listeners.size).toBe(0);
  });

  it('keeps the query that decides what a phone is', () => {
    expect(MOBILE_QUERY).toBe('(max-width: 767px), (pointer: coarse) and (max-height: 600px)');
  });
});
