import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { RootState } from '@react-three/fiber';
import { WebglContextLossReportSchema } from '@shared/telemetry';
import {
  attachWebglResilience,
  DEFAULT_RESTORE_TIMEOUT_MS,
  getSessionContextLossCount,
  resetContextLossCountForTests,
} from './webglResilience';

function canvasState(): { canvas: HTMLCanvasElement; state: RootState } {
  const canvas = document.createElement('canvas');
  return { canvas, state: { gl: { domElement: canvas } } as unknown as RootState };
}

function loseContext(canvas: HTMLCanvasElement): Event {
  const event = new Event('webglcontextlost', { cancelable: true });
  canvas.dispatchEvent(event);
  return event;
}

const restoreContext = (canvas: HTMLCanvasElement) => canvas.dispatchEvent(new Event('webglcontextrestored'));

describe('attachWebglResilience', () => {
  beforeEach(() => {
    resetContextLossCountForTests();
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response())));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('asks the browser to restore a lost context', () => {
    const { canvas, state } = canvasState();
    attachWebglResilience(state);

    expect(loseContext(canvas).defaultPrevented).toBe(true);
  });

  it('gives up on a context the browser never restores', () => {
    const { canvas, state } = canvasState();
    const onRestoreTimeout = vi.fn();
    attachWebglResilience(state, { onRestoreTimeout });

    loseContext(canvas);
    vi.advanceTimersByTime(DEFAULT_RESTORE_TIMEOUT_MS - 1);
    expect(onRestoreTimeout).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onRestoreTimeout).toHaveBeenCalledTimes(1);
  });

  it('does not give up when the context comes back in time', () => {
    const { canvas, state } = canvasState();
    const onRestoreTimeout = vi.fn();
    const onRestored = vi.fn();
    attachWebglResilience(state, { onRestoreTimeout, onRestored, restoreTimeoutMs: 1000 });

    loseContext(canvas);
    vi.advanceTimersByTime(500);
    restoreContext(canvas);
    vi.advanceTimersByTime(5000);

    expect(onRestored).toHaveBeenCalledTimes(1);
    expect(onRestoreTimeout).not.toHaveBeenCalled();
  });

  it('times each loss on its own', () => {
    const { canvas, state } = canvasState();
    const onRestoreTimeout = vi.fn();
    attachWebglResilience(state, { onRestoreTimeout, restoreTimeoutMs: 1000 });

    loseContext(canvas);
    restoreContext(canvas);
    loseContext(canvas);
    vi.advanceTimersByTime(1000);

    expect(onRestoreTimeout).toHaveBeenCalledTimes(1);
  });

  it('attaches its listeners once per canvas', () => {
    const { canvas, state } = canvasState();
    const onLost = vi.fn();
    attachWebglResilience(state, { onLost });
    attachWebglResilience(state, { onLost });

    loseContext(canvas);

    expect(onLost).toHaveBeenCalledTimes(1);
  });

  it('reports the loss and the recovery', () => {
    const { canvas, state } = canvasState();
    attachWebglResilience(state);

    loseContext(canvas);
    restoreContext(canvas);

    const bodies = vi.mocked(fetch).mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(bodies).toEqual([{ recovered: false, lossCount: 1 }, { recovered: true, lossCount: 1 }]);
  });

  const lastBody = () => {
    const calls = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls;
    return JSON.parse(calls[calls.length - 1][1].body as string);
  };

  it('counts losses across canvases in the session', () => {
    const a = canvasState();
    const b = canvasState();
    attachWebglResilience(a.state);
    attachWebglResilience(b.state);
    loseContext(a.canvas);
    loseContext(b.canvas);
    expect(getSessionContextLossCount()).toBe(2);
    expect(lastBody().lossCount).toBe(2);
  });

  it('sends the report context and validates against the shared schema', () => {
    const { canvas, state } = canvasState();
    attachWebglResilience(state, {
      getReportContext: () => ({
        renderer: 'x'.repeat(300),
        gpuClass: 'integrated',
        phase: 'battle',
        players: 4,
        deviceMemory: 8,
        hardwareConcurrency: 8,
        quality: 'low',
      }),
    });
    loseContext(canvas);
    const body = lastBody();
    expect(body.recovered).toBe(false);
    expect(body.renderer).toHaveLength(200);
    expect(body.gpuClass).toBe('integrated');
    expect(WebglContextLossReportSchema.safeParse(body).success).toBe(true);
  });

  it('still reports when getReportContext throws', () => {
    const { canvas, state } = canvasState();
    attachWebglResilience(state, {
      getReportContext: () => {
        throw new Error('boom');
      },
    });
    loseContext(canvas);
    expect(lastBody()).toEqual({ recovered: false, lossCount: 1 });
  });
});
