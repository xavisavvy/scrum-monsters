import { render, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { BuffIconRow } from './BuffIconRow';

function effect(effectType: string, durationMs: number, remainingMs: number, value = 1) {
  const now = Date.now();
  return {
    effectType,
    value,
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

  it('puts square debuff icons first, named with their seconds and percent', () => {
    useGameState.setState({
      activeEffects: {
        p1: [
          effect('shield', 10000, 5000),
          effect('drained', 6000, 6000, 25),
          effect('dodge', 10000, 5000),
          effect('silenced', 5000, 5000),
        ],
      },
    });
    const { getAllByRole, getByTestId } = render(<BuffIconRow targetKey="p1" />);
    expect(getAllByRole('img').map(el => el.getAttribute('data-testid'))).toEqual([
      'buff-icon-silenced',
      'buff-icon-drained',
      'buff-icon-dodge',
      'buff-icon-shield',
    ]);

    const silenced = getByTestId('buff-icon-silenced');
    const drained = getByTestId('buff-icon-drained');
    expect(silenced.getAttribute('aria-label')).toBe('Silenced, abilities locked, 5s left');
    expect(drained.getAttribute('aria-label')).toBe('Drained, 25% less damage, 6s left');
    expect(silenced.textContent).toBe('\u{1F910}');
    expect(drained.textContent).toBe('\u{1F4A4}');
    for (const el of [silenced, drained]) {
      expect(el.style.borderRadius).toBe('4px');
      expect(el.className).not.toContain('rounded-full');
    }
    expect(getByTestId('buff-icon-dodge').className).toContain('rounded-full');
    expect(getByTestId('buff-icon-shield').className).toContain('rounded-full');
  });
});
