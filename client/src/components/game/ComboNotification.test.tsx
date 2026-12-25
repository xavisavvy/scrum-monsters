import { render, renderHook, screen, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ComboNotification } from './ComboNotification';
import { useComboState, useComboSync } from '@/lib/stores/useComboState';
import { useWebSocket } from '@/lib/stores/useWebSocket';

/** Deliver combo:triggered through the real sync hook. */
function trigger(over: Record<string, unknown> = {}) {
  const handlers = new Map<string, (data: unknown) => void>();
  const socket = {
    on: (event: string, handler: (data: unknown) => void) => handlers.set(event, handler),
    off: vi.fn(),
  };
  useWebSocket.setState({ socket: socket as any });
  const sync = renderHook(() => useComboSync());
  act(() => {
    handlers.get('combo:triggered')!({
      comboId: 'shield_wall',
      comboName: 'Shield Wall',
      damage: 195,
      damageMultiplier: 1.3,
      visualEffect: 'shield_barrier',
      ...over,
    });
  });
  sync.unmount();
}

describe('ComboNotification', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useComboState.setState({ activeCombo: null, comboHistory: [] });
  });

  afterEach(() => {
    useWebSocket.setState({ socket: null });
    vi.useRealTimers();
  });

  it('shows the damage of a combo that lands', () => {
    render(<ComboNotification />);
    trigger();
    expect(screen.getByText('Shield Wall!')).toBeTruthy();
    expect(screen.getByText('195 DMG')).toBeTruthy();
    expect(screen.queryByText('MISS')).toBeNull();
  });

  it('shows MISS and no damage number for a combo that misses', () => {
    const { container } = render(<ComboNotification />);
    trigger({ damage: 0, missed: true });
    expect(screen.getByText('Shield Wall!')).toBeTruthy();
    expect(screen.getByText('MISS')).toBeTruthy();
    expect(container.textContent).not.toContain('DMG');
  });

  it('leaves no timer behind when unmounted during the fade', () => {
    const view = render(<ComboNotification />);
    trigger();
    act(() => vi.advanceTimersByTime(2500));
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not let a fading combo dismiss the next one', () => {
    render(<ComboNotification />);
    trigger();
    act(() => vi.advanceTimersByTime(2700));
    trigger({ comboName: 'Blessed Strike' });
    act(() => vi.advanceTimersByTime(400));
    expect(screen.getByText('Blessed Strike!')).toBeTruthy();
    expect(useComboState.getState().activeCombo?.comboName).toBe('Blessed Strike');
  });
});
