import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useQuality } from '@/lib/settings/qualitySettings';
import { useCountPulse } from './useCountPulse';

const { motion } = vi.hoisted(() => ({ motion: { reduced: false } }));
vi.mock('framer-motion', () => ({ useReducedMotion: () => motion.reduced }));

const render = (count: number) =>
  renderHook(({ value }) => useCountPulse(value), { initialProps: { value: count } });
const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe('useCountPulse', () => {
  const animations = useQuality.getState().animations;

  beforeEach(() => {
    vi.useFakeTimers();
    motion.reduced = false;
    useQuality.setState({ animations: 'full' });
  });

  afterEach(() => {
    vi.useRealTimers();
    useQuality.setState({ animations });
  });

  it('is false on first render', () => {
    expect(render(3).result.current).toBe(false);
  });

  it('is true for 200 ms after a rise', () => {
    const { result, rerender } = render(1);
    rerender({ value: 2 });
    expect(result.current).toBe(true);
    pass(199);
    expect(result.current).toBe(true);
    pass(1);
    expect(result.current).toBe(false);
  });

  it('restarts the 200 ms on a second rise', () => {
    const { result, rerender } = render(1);
    rerender({ value: 2 });
    pass(150);
    rerender({ value: 3 });
    pass(150);
    expect(result.current).toBe(true);
    pass(50);
    expect(result.current).toBe(false);
  });

  it('is false on a fall', () => {
    const { result, rerender } = render(2);
    rerender({ value: 1 });
    expect(result.current).toBe(false);
  });

  it.each([
    ['the system asks for reduced motion', () => { motion.reduced = true; }],
    ['animations are reduced in settings', () => { useQuality.setState({ animations: 'reduced' }); }],
  ])('stays false when %s', (_name, reduce) => {
    reduce();
    const { result, rerender } = render(1);
    rerender({ value: 2 });
    expect(result.current).toBe(false);
  });
});
