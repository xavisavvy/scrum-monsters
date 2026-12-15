import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import { MagicEffect, scaledParticleCount } from './MagicEffect';
import { useQuality } from '@/lib/settings/qualitySettings';

afterEach(() => {
  cleanup();
  useQuality.setState({ choice: 'high', effectiveLevel: 'high' });
  vi.useRealTimers();
});

function count(type: 'confetti' | 'sleep', level: 'low' | 'medium' | 'high') {
  useQuality.setState({ choice: level, effectiveLevel: level });
  render(<MagicEffect type={type} x={0} y={0} />);
  const n = screen.getAllByTestId('magic-particle').length;
  cleanup();
  return n;
}

describe('MagicEffect particle scaling', () => {
  it('scales confetti 20 -> 8/14/20', () => {
    expect(count('confetti', 'low')).toBe(8);
    expect(count('confetti', 'medium')).toBe(14);
    expect(count('confetti', 'high')).toBe(20);
  });

  it('floors sleep (6) at 3', () => {
    expect(count('sleep', 'low')).toBe(3);
    expect(count('sleep', 'medium')).toBe(4);
    expect(count('sleep', 'high')).toBe(6);
  });

  it('helper floors at 3', () => {
    expect(scaledParticleCount(1, 0.4)).toBe(3);
  });

  it('still fires onComplete after duration', () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();
    render(<MagicEffect type="sleep" x={0} y={0} duration={500} onComplete={onComplete} />);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
