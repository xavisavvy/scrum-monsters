import { render, renderHook } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConnectionIndicator } from './ConnectionIndicator';
import { useQuietConnectedPill } from '@/lib/hooks/usePillBar';

const ws = vi.hoisted(() => ({
  state: { isConnected: true, reconnection: { status: 'connected', attempt: 0, maxAttempts: 5 } } as any,
}));
vi.mock('@/lib/stores/useWebSocket', () => ({ useWebSocket: () => ws.state }));

function stateOf(isConnected: boolean, status: string) {
  ws.state = { isConnected, reconnection: { status, attempt: 1, maxAttempts: 5 } };
  const { container } = render(<ConnectionIndicator />);
  return (container.firstElementChild as HTMLElement).getAttribute('data-connection-state');
}

describe('ConnectionIndicator data-connection-state', () => {
  it.each([
    [true, 'connected', 'connected'],
    [false, 'reconnecting', 'reconnecting'],
    [false, 'failed', 'failed'],
    [false, 'idle', 'issues'],
  ])('isConnected=%s status=%s -> %s', (c, status, expected) => {
    expect(stateOf(c, status)).toBe(expected);
  });
});

describe('useQuietConnectedPill', () => {
  beforeEach(() => {
    delete document.documentElement.dataset.connectionPill;
  });
  it('sets the attribute while mounted and removes it on unmount', () => {
    const { unmount } = renderHook(() => useQuietConnectedPill());
    expect(document.documentElement.dataset.connectionPill).toBe('quiet');
    unmount();
    expect(document.documentElement.dataset.connectionPill).toBeUndefined();
  });
  it('removes it when active becomes false', () => {
    const { rerender } = renderHook(({ a }) => useQuietConnectedPill(a), { initialProps: { a: true } });
    rerender({ a: false });
    expect(document.documentElement.dataset.connectionPill).toBeUndefined();
  });
});
