import { render, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { BuffIconRow } from './BuffIconRow';

function effect(effectType: string, durationMs: number, remainingMs: number) {
  const now = Date.now();
  return {
    effectType,
    value: 1,
    durationMs,
    startedAt: now - (durationMs - remainingMs),
    expiresAt: now + remainingMs,
  } as any;
}

describe('BuffIconRow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useGameState.setState({ activeEffects: {} });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders nothing with no effects', () => {
    const { container } = render(<BuffIconRow targetKey="p1" />);
    expect(container.firstChild).toBeNull();
  });

  it('renders one labelled icon per active buff', () => {
    useGameState.setState({
      activeEffects: { p1: [effect('crit_boost', 10000, 6000), effect('shield', 10000, 5000)] },
    });
    const { getByTestId } = render(<BuffIconRow targetKey="p1" />);
    expect(getByTestId('buff-icon-crit_boost').getAttribute('aria-label')).toBe(
      'Eagle Eye crit boost, 6s left',
    );
    expect(getByTestId('buff-icon-shield').getAttribute('aria-label')).toContain('Shield');
  });

  it('skips expired entries and attack_slow', () => {
    useGameState.setState({
      activeEffects: {
        p1: [effect('dodge', 10000, -1000), effect('attack_slow', 10000, 5000), effect('damage_boost', 10000, 5000)],
      },
    });
    const { queryByTestId } = render(<BuffIconRow targetKey="p1" />);
    expect(queryByTestId('buff-icon-dodge')).toBeNull();
    expect(queryByTestId('buff-icon-attack_slow')).toBeNull();
    expect(queryByTestId('buff-icon-damage_boost')).toBeTruthy();
  });

  it('ring reflects remaining share and drains over time, then disappears', () => {
    useGameState.setState({ activeEffects: { p1: [effect('crit_boost', 10000, 6000)] } });
    const { getByTestId, queryByTestId } = render(<BuffIconRow targetKey="p1" />);
    expect(getByTestId('buff-icon-crit_boost').getAttribute('style')).toContain('60%');
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(getByTestId('buff-icon-crit_boost').getAttribute('style')).toContain('40%');
    act(() => {
      vi.advanceTimersByTime(4500);
    });
    expect(queryByTestId('buff-icon-crit_boost')).toBeNull();
  });

  it('ignores other targets', () => {
    useGameState.setState({ activeEffects: { p2: [effect('shield', 10000, 5000)] } });
    const { container } = render(<BuffIconRow targetKey="p1" />);
    expect(container.firstChild).toBeNull();
  });
});
