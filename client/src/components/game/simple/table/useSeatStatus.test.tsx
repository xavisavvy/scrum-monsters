import { act, renderHook } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { useSeatStatus } from './useSeatStatus';

const setOffline = (...ids: string[]) =>
  useGameState.setState({ currentLobby: { id: 'L1', offlinePlayerIds: ids } as any });
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

function setTabHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}

function mount(revealed = false) {
  let renders = 0;
  const view = renderHook(
    (props: { revealed: boolean }) => {
      renders++;
      return useSeatStatus(props.revealed);
    },
    { initialProps: { revealed } },
  );
  return { ...view, renders: () => renders };
}

beforeEach(() => {
  vi.useFakeTimers();
  setOffline();
});
afterEach(() => {
  // Removes the override, so the environment's own getter is back.
  delete (document as any).hidden;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('useSeatStatus offline', () => {
  it('is offline at once and dimmed after 15 s, with one render at that moment', () => {
    const { result, renders } = mount();
    expect(result.current.isOffline('a')).toBe(false);
    act(() => setOffline('a'));
    expect(result.current.isOffline('a')).toBe(true);
    expect(result.current.isOffline('b')).toBe(false);
    const before = renders();
    wait(14_999);
    expect(result.current.isDimmed('a')).toBe(false);
    expect(renders()).toBe(before);
    wait(1);
    expect(result.current.isDimmed('a')).toBe(true);
    expect(renders()).toBe(before + 1);
    wait(60_000);
    expect(renders()).toBe(before + 1);
  });

  it('starts over when a player comes back and leaves again', () => {
    const { result } = mount();
    act(() => setOffline('a'));
    wait(10_000);
    act(() => setOffline());
    expect(result.current.isOffline('a')).toBe(false);
    wait(1_000);
    act(() => setOffline('a'));
    wait(14_999);
    expect(result.current.isDimmed('a')).toBe(false);
    wait(1);
    expect(result.current.isDimmed('a')).toBe(true);
    act(() => setOffline());
    expect(result.current.isDimmed('a')).toBe(false);
  });

  it('dims two players as far apart as they left', () => {
    const { result } = mount();
    act(() => setOffline('a'));
    wait(5_000);
    act(() => setOffline('a', 'b'));
    wait(10_000);
    expect(result.current.isDimmed('a')).toBe(true);
    expect(result.current.isDimmed('b')).toBe(false);
    wait(4_999);
    expect(result.current.isDimmed('b')).toBe(false);
    wait(1);
    expect(result.current.isDimmed('b')).toBe(true);
  });
});

describe('useSeatStatus bob', () => {
  it('pauses for 1,200 ms at the reveal', () => {
    const { result, rerender } = mount();
    expect(result.current.bobPaused).toBe(false);
    rerender({ revealed: true });
    expect(result.current.bobPaused).toBe(true);
    wait(1_199);
    expect(result.current.bobPaused).toBe(true);
    wait(1);
    expect(result.current.bobPaused).toBe(false);
  });

  it('pauses while the tab is hidden', () => {
    const { result } = mount();
    act(() => setTabHidden(true));
    expect(result.current.bobPaused).toBe(true);
    act(() => setTabHidden(false));
    expect(result.current.bobPaused).toBe(false);
  });

  it('clears its timers and its listener on unmount', () => {
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    const { unmount } = mount(true);
    act(() => setOffline('a'));
    expect(vi.getTimerCount()).toBe(2);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    const listener = add.mock.calls.find(([type]) => type === 'visibilitychange')![1];
    expect(remove).toHaveBeenCalledWith('visibilitychange', listener);
  });
});
