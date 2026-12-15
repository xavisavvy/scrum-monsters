/**
 * UAT bug #3: a WebGL context the browser never restores left the tavern
 * scene dead until a page reload. TavernScene now remounts its Canvas
 * (a new canvas gets a new context), and drops the decorative scene after
 * MAX_CONTEXT_REMOUNTS failed attempts.
 */
import React from 'react';
import { render, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { WebglResilienceOptions } from '@/lib/utils/webglResilience';
import { TavernScene, MAX_CONTEXT_REMOUNTS, resetStepDownNoticeForTests } from './TavernScene';
import { useQuality } from '@/lib/settings/qualitySettings';
import { getSessionContextLossCount } from '@/lib/utils/webglResilience';
import { toast } from 'sonner';

const { canvasMounts, resilience, frameloops } = vi.hoisted(() => ({
  frameloops: [] as string[],
  canvasMounts: [] as number[],
  resilience: [] as WebglResilienceOptions[],
}));

vi.mock('@react-three/fiber', async () => {
  const { useEffect, useRef } = await import('react');
  let nextId = 0;
  return {
    Canvas: ({ children, onCreated, frameloop }: { children: React.ReactNode; onCreated?: (s: unknown) => void; frameloop?: string }) => {
      if (frameloop) frameloops.push(frameloop);
      const id = useRef(++nextId);
      useEffect(() => {
        canvasMounts.push(id.current);
        const canvas = document.createElement('canvas');
        document.body.appendChild(canvas);
        onCreated?.({ gl: { domElement: canvas, getContext: () => null } });
      }, [onCreated]);
      return <div data-testid="canvas">{children}</div>;
    },
    useFrame: () => {},
    useThree: (sel: (s: unknown) => unknown) => sel({ invalidate: () => {} }),
  };
});
vi.mock('@react-three/drei', () => ({
  PerformanceMonitor: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('sonner', () => ({ toast: { warning: vi.fn() } }));
vi.mock('@/lib/utils/webglResilience', () => ({
  getSessionContextLossCount: vi.fn(() => 0),
  attachWebglResilience: (_state: unknown, options: WebglResilienceOptions) => {
    resilience.push(options);
  },
}));
vi.mock('three', () => ({ Points: class Points {} }));

const latestContextGivesUp = () => act(() => resilience[resilience.length - 1].onRestoreTimeout?.());

describe('TavernScene — context the browser never restores', () => {
  beforeEach(() => {
    canvasMounts.length = 0;
    resilience.length = 0;
    frameloops.length = 0;
    resetStepDownNoticeForTests();
    vi.mocked(toast.warning).mockClear();
  });

  it('steps down silently on the first loss and once on the second', () => {
    const forceLowReduced = vi.fn();
    const setSettingsOpen = vi.fn();
    useQuality.setState({ forceLowReduced, setSettingsOpen } as never);
    render(<TavernScene isMobile={false} />);
    const opts = resilience[resilience.length - 1];

    vi.mocked(getSessionContextLossCount).mockReturnValue(1);
    opts.onLost?.({} as never);
    expect(forceLowReduced).not.toHaveBeenCalled();
    expect(toast.warning).not.toHaveBeenCalled();

    vi.mocked(getSessionContextLossCount).mockReturnValue(2);
    opts.onLost?.({} as never);
    expect(forceLowReduced).toHaveBeenCalledTimes(1);
    expect(toast.warning).toHaveBeenCalledTimes(1);
    const [title, cfg] = vi.mocked(toast.warning).mock.calls[0] as [string, any];
    expect(title).toBe('Graphics reset to Low');
    expect(cfg.duration).toBe(6000);
    expect(cfg.description).toBe(
      'Your device lost its graphics canvas twice, so the game now runs at Low quality with Reduced animations.',
    );
    cfg.action.onClick();
    expect(setSettingsOpen).toHaveBeenCalledWith(true);

    vi.mocked(getSessionContextLossCount).mockReturnValue(3);
    opts.onLost?.({} as never);
    expect(toast.warning).toHaveBeenCalledTimes(1);
  });

  it('builds the report context from stores', () => {
    render(<TavernScene isMobile={false} />);
    const ctx = resilience[resilience.length - 1].getReportContext?.();
    expect(ctx).toMatchObject({ phase: 'unknown', players: 0 });
    expect(['low', 'medium', 'high']).toContain(ctx?.quality);
  });

  it('caps frames on Low and runs always on High', () => {
    useQuality.setState({ effectiveLevel: 'low' } as never);
    const low = render(<TavernScene isMobile={false} />);
    expect(frameloops[frameloops.length - 1]).toBe('demand');
    low.unmount();
    useQuality.setState({ effectiveLevel: 'high' } as never);
    render(<TavernScene isMobile={false} />);
    expect(frameloops[frameloops.length - 1]).toBe('always');
  });

  it('remounts the Canvas to get a new WebGL context', () => {
    const { getAllByTestId } = render(<TavernScene isMobile={false} />);
    expect(canvasMounts).toHaveLength(1);

    latestContextGivesUp();

    expect(canvasMounts).toHaveLength(2);
    expect(canvasMounts[1]).not.toBe(canvasMounts[0]);
    expect(getAllByTestId('canvas')).toHaveLength(1);
  });

  it(`drops the decorative scene after ${MAX_CONTEXT_REMOUNTS} failed remounts`, () => {
    const { queryByTestId } = render(<TavernScene isMobile={false} />);

    for (let i = 0; i < MAX_CONTEXT_REMOUNTS; i++) latestContextGivesUp();
    expect(queryByTestId('canvas')).not.toBeNull();
    expect(canvasMounts).toHaveLength(MAX_CONTEXT_REMOUNTS + 1);

    latestContextGivesUp();
    expect(queryByTestId('canvas')).toBeNull();
  });
});
