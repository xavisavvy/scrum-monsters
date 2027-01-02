import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useQuality } from '@/lib/settings/qualitySettings';
import { useComboState } from '@/lib/stores/useComboState';
import { useGameState } from '@/lib/stores/useGameState';
import { LimitBreak } from './LimitBreak';

const count = (remainingSeconds: number, active = true) =>
  act(() => useGameState.setState({ countdown: { active, remainingSeconds, multiplier: 2.7 } as any }));

const combo = (over: Record<string, unknown> = {}) =>
  act(() =>
    useComboState.getState().showCombo({
      comboId: 'consensus_ultimate',
      comboName: 'Consensus Ultimate',
      damage: 300,
      damageMultiplier: 3,
      visualEffect: 'consensus_blast',
      isConsensusUltimate: true,
      timestamp: Date.now(),
      ...over,
    }),
  );

const line = () => screen.getByTestId('limit-break-line');
const overlay = () => screen.queryByTestId('limit-break');

beforeEach(() => {
  vi.useFakeTimers();
  useGameState.setState({ countdown: null });
  useComboState.setState({ activeCombo: null, comboHistory: [] });
  useQuality.setState({ animations: 'full' });
});
afterEach(() => vi.useRealTimers());

describe('LimitBreak', () => {
  it('keeps toasts below a class combo while it shows, and not during the count', () => {
    const clear = () => document.documentElement.style.getPropertyValue('--phone-toast-clear');
    const { unmount } = render(<LimitBreak />);
    expect(clear()).toBe('');
    combo({ comboId: 'field_upgrade', comboName: 'Field Upgrade', damageMultiplier: 1.6, isConsensusUltimate: false });
    expect(line().textContent).toBe('Field Upgrade! 1.6x');
    expect(clear()).toMatch(/^\d+px$/);
    count(9);
    expect(clear()).toBe('');
    act(() => useGameState.setState({ countdown: null }));
    expect(clear()).toMatch(/px$/);
    act(() => vi.advanceTimersByTime(2500));
    expect(clear()).toBe('');
    combo();
    unmount();
    expect(clear()).toBe('');
  });

  it('draws nothing without a count or a combo', () => {
    render(<LimitBreak />);
    expect(overlay()).toBeNull();
  });

  it('shows the count, the multiplier and the combo, over the boss and with no control', () => {
    render(<LimitBreak />);
    count(9);
    combo();
    expect(screen.getByTestId('limit-break-count').textContent).toBe('9');
    expect(overlay()!.textContent).toContain('LIMIT BREAK');
    expect(overlay()!.textContent).toContain('Damage 2.7x');
    expect(line().textContent).toBe('Consensus Ultimate! 3.0x');
    expect(overlay()!.hasAttribute('data-over-boss')).toBe(true);
    expect(overlay()!.querySelector('button, a, input, div')).toBeNull();
  });

  it('announces the count once, not each second', () => {
    render(<LimitBreak />);
    count(9);
    expect(screen.getByRole('status').textContent).toBe('Limit Break');
    count(8);
    expect(screen.getByRole('status').textContent).toBe('Limit Break');
  });

  it.each([[4, false], [3, true], [1, true]])('at %i seconds says the multiplier drops: %s', (seconds, drops) => {
    render(<LimitBreak />);
    count(seconds as number);
    expect(line().textContent === 'Multiplier dropping!').toBe(drops);
  });

  it('shows STRIKE! after the count, and nothing in the gap before it', () => {
    render(<LimitBreak />);
    count(2, false);
    expect(overlay()).toBeNull();
    count(0, false);
    expect(screen.getByTestId('limit-break-count').textContent).toBe('STRIKE!');
  });

  it('shows a combo without a count, and removes it after 3 seconds', () => {
    render(<LimitBreak />);
    combo({ comboName: 'Shield Wall', damageMultiplier: 1.3 });
    expect(line().textContent).toBe('Shield Wall! 1.3x');
    expect(overlay()!.textContent).not.toContain('LIMIT BREAK');
    act(() => vi.advanceTimersByTime(2500));
    expect(line().className).toContain('lb-faded');
    act(() => vi.advanceTimersByTime(500));
    expect(overlay()).toBeNull();
    expect(useComboState.getState().activeCombo).toBeNull();
  });

  it('says when a combo missed', () => {
    render(<LimitBreak />);
    combo({ comboName: 'Shield Wall', damageMultiplier: 1.3, missed: true });
    expect(line().textContent).toBe('Shield Wall! 1.3x MISS');
  });

  it('moves nothing with reduced animations', () => {
    render(<LimitBreak />);
    count(5);
    expect(overlay()!.className).toContain('lb-motion');
    act(() => useQuality.setState({ animations: 'reduced' }));
    expect(overlay()!.className).not.toContain('lb-motion');
  });
});
