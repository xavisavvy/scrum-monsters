import { render, renderHook } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConnectionIndicator } from './ConnectionIndicator';
import { useQuietConnectedPill } from '@/lib/hooks/usePillBar';

const ws = vi.hoisted(() => ({
  state: { isConnected: true, reconnection: { status: 'connected', attempt: 0, maxAttempts: 5 } } as any,
}));
vi.mock('@/lib/stores/useWebSocket', () => ({ useWebSocket: () => ws.state }));
const phone = vi.hoisted(() => ({ is: false }));
vi.mock('@/hooks/use-is-mobile', () => ({ useIsMobile: () => phone.is }));
beforeEach(() => {
  phone.is = false;
});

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

describe('ConnectionIndicator on a phone and on desktop', () => {
  const root = document.documentElement;
  const set = (isConnected: boolean, status: string) => {
    ws.state = { isConnected, reconnection: { status, attempt: 1, maxAttempts: 5 } };
  };

  it('renders nothing on a phone while connected, and keeps no room', () => {
    phone.is = true;
    set(true, 'connected');
    const { container } = render(<ConnectionIndicator />);
    expect(container.firstElementChild).toBeNull();
    expect(root.dataset.connectionProblem).toBeUndefined();
    expect(root.style.getPropertyValue('--phone-pill-room')).toBe('');
  });

  it.each([
    ['reconnecting', 'Reconnecting... (1/5)'],
    ['failed', 'Connection Failed'],
    ['idle', 'Connection Issues'],
  ])('shows only a named icon on a phone when %s', (status, title) => {
    phone.is = true;
    set(false, status);
    const { getByRole, unmount } = render(<ConnectionIndicator />);
    const badge = getByRole('status', { name: title });
    expect(badge.getAttribute('title')).toBe(title);
    expect(badge.textContent).toBe('');
    expect(badge.querySelector('svg')).not.toBeNull();
    expect(badge.className).toContain('h-11 w-11');
    expect(root.dataset.connectionProblem).toBe('true');
    expect(root.style.getPropertyValue('--phone-pill-room')).toBe('52px');
    unmount();
    expect(root.dataset.connectionProblem).toBeUndefined();
    expect(root.style.getPropertyValue('--phone-pill-room')).toBe('');
  });

  it('gives the room back when the phone reconnects', () => {
    phone.is = true;
    set(false, 'reconnecting');
    const { rerender } = render(<ConnectionIndicator />);
    set(true, 'connected');
    rerender(<ConnectionIndicator />);
    expect(root.style.getPropertyValue('--phone-pill-room')).toBe('');
  });

  it('keeps the labelled badge on desktop and publishes nothing', () => {
    set(true, 'connected');
    const { container } = render(<ConnectionIndicator />);
    expect(container.textContent).toBe('Online');
    expect(container.querySelector('[role="status"]')).toBeNull();
    set(false, 'failed');
    expect(render(<ConnectionIndicator />).container.textContent).toBe('Offline');
    expect(root.dataset.connectionProblem).toBeUndefined();
  });
});
