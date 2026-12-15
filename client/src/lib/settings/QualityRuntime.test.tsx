import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, act } from '@testing-library/react';

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), {
    warning: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
  }),
}));

import { toast } from 'sonner';
import { QualityRuntime, resetQualityRuntimeForTests } from './QualityRuntime';
import { useQuality } from './qualitySettings';
import type { createFpsSampler } from './fpsSampler';

function fakeSampler() {
  const start = vi.fn();
  const stop = vi.fn();
  let fire: (fps: number) => void = () => {};
  const factory = ((opts: { onSustainedLow: (fps: number) => void }) => {
    fire = opts.onSustainedLow;
    return { start, stop };
  }) as unknown as typeof createFpsSampler;
  return { factory, start, stop, fire: (fps = 15) => fire(fps) };
}

beforeEach(() => {
  localStorage.clear();
  useQuality.setState(useQuality.getInitialState(), true);
  resetQualityRuntimeForTests();
  vi.mocked(toast).mockClear();
});

describe('QualityRuntime', () => {
  it('applies the Auto guess once on mount', () => {
    const s = fakeSampler();
    render(<QualityRuntime probe={() => 'Intel(R) UHD Graphics 620'} createSampler={s.factory} />);
    const st = useQuality.getState();
    expect(st.autoGuessApplied).toBe(true);
    expect(st.effectiveLevel).toBe('low');
    expect(st.animations).toBe('reduced');
  });

  it('steps down and toasts once with an Open Settings action', () => {
    const s = fakeSampler();
    render(<QualityRuntime probe={() => 'NVIDIA GeForce RTX 3060'} createSampler={s.factory} />);
    expect(s.start).toHaveBeenCalled();
    act(() => s.fire());
    expect(useQuality.getState().autoLevel).toBe('medium');
    expect(toast).toHaveBeenCalledTimes(1);
    const [title, options] = vi.mocked(toast).mock.calls[0] as [
      string,
      { description: string; duration: number; action: { label: string; onClick: () => void } },
    ];
    expect(title).toBe('Quality lowered to keep the game smooth');
    expect(options.description).toBe('Auto switched to Medium. You can change this in Settings.');
    expect(options.duration).toBe(6000);
    expect(options.action.label).toBe('Open Settings');
    options.action.onClick();
    expect(useQuality.getState().settingsOpen).toBe(true);
  });

  it('does nothing for a manual choice', () => {
    useQuality.getState().setChoice('low');
    const s = fakeSampler();
    render(<QualityRuntime probe={() => null} createSampler={s.factory} />);
    expect(s.start).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it('mirrors animations to the document', () => {
    const s = fakeSampler();
    render(<QualityRuntime probe={() => 'Apple M1'} createSampler={s.factory} />);
    expect(document.documentElement.dataset.animations).toBe('full');
    act(() => useQuality.getState().setAnimations('reduced'));
    expect(document.documentElement.dataset.animations).toBe('reduced');
  });
});
