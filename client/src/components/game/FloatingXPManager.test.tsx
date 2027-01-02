import { afterEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useProgression } from '@/lib/stores/useProgression';
import { FloatingXPManager } from './FloatingXPManager';

describe('FloatingXPManager on desktop', () => {
  afterEach(() => useProgression.setState({ pendingXPGains: [] }));

  it('starts boss damage experience left of the boss, clear of the damage numbers', () => {
    useProgression.setState({ pendingXPGains: [{ id: 'g', amount: 20, source: 'boss_damage', timestamp: 0 }] });
    render(<FloatingXPManager />);
    const number = screen.getByText('+20 XP');
    expect(parseFloat(number.style.left)).toBeCloseTo(window.innerWidth * 0.28);
    expect(parseFloat(number.style.top)).toBeCloseTo(window.innerHeight * 0.6);
  });
});
