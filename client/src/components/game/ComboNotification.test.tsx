import { render, renderHook, screen, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ComboNotification } from './ComboNotification';
import { useComboState, useComboSync } from '@/lib/stores/useComboState';
import { useWebSocket } from '@/lib/stores/useWebSocket';

/** Deliver one socket event through the real sync hook. */
function deliver(event: string, data: Record<string, unknown>) {
  const handlers = new Map<string, (data: unknown) => void>();
  const socket = {
    on: (event: string, handler: (data: unknown) => void) => handlers.set(event, handler),
    off: vi.fn(),
  };
  useWebSocket.setState({ socket: socket as any });
  const sync = renderHook(() => useComboSync());
  act(() => {
    handlers.get(event)!(data);
  });
  sync.unmount();
}

const trigger = (over: Record<string, unknown> = {}) =>
  deliver('combo:triggered', {
    comboId: 'shield_wall',
    comboName: 'Shield Wall',
    damage: 195,
    damageMultiplier: 1.3,
    visualEffect: 'shield_barrier',
    ...over,
  });
const changePhase = (newPhase: string) => deliver('session:phase_changed', { oldPhase: 'battle', newPhase });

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

  it.each(['next_level', 'victory', 'battle'])('goes away when the team moves on to %s', (newPhase) => {
    const view = render(<ComboNotification />);
    trigger();
    changePhase(newPhase);
    expect(screen.queryByText('Shield Wall!')).toBeNull();
    view.unmount();
    render(<ComboNotification />);
    expect(screen.queryByText('Shield Wall!')).toBeNull();
  });

  it('survives the reveal, and still closes when the battle screen is swapped', () => {
    const first = render(<ComboNotification />);
    trigger();
    changePhase('reveal');
    render(<ComboNotification />);
    first.unmount();
    changePhase('discussion');
    expect(screen.getByText('Shield Wall!')).toBeTruthy();
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.queryByText('Shield Wall!')).toBeNull();
  });

  it('keeps fading, instead of playing again, when the screen is swapped during the fade', () => {
    const first = render(<ComboNotification />);
    trigger();
    act(() => vi.advanceTimersByTime(2700));
    first.unmount();
    const { container } = render(<ComboNotification />);
    expect(container.firstElementChild!.className).toContain('opacity-0');
    act(() => vi.advanceTimersByTime(300));
    expect(screen.queryByText('Shield Wall!')).toBeNull();
    expect(useComboState.getState().activeCombo).toBeNull();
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
