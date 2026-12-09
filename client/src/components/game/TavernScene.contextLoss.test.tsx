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
import { TavernScene, MAX_CONTEXT_REMOUNTS } from './TavernScene';

const { canvasMounts, resilience } = vi.hoisted(() => ({
  canvasMounts: [] as number[],
  resilience: [] as WebglResilienceOptions[],
}));

vi.mock('@react-three/fiber', async () => {
  const { useEffect, useRef } = await import('react');
  let nextId = 0;
  return {
    Canvas: ({ children, onCreated }: { children: React.ReactNode; onCreated?: (s: unknown) => void }) => {
      const id = useRef(++nextId);
      useEffect(() => {
        canvasMounts.push(id.current);
        onCreated?.({ gl: { domElement: document.createElement('canvas') } });
      }, [onCreated]);
      return <div data-testid="canvas">{children}</div>;
    },
  };
});
vi.mock('@react-three/drei', () => ({
  PerformanceMonitor: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/lib/utils/webglResilience', () => ({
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
