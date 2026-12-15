/**
 * WebGL context-loss resilience helper for @react-three/fiber Canvas mounts.
 *
 * Without `event.preventDefault()` on the `webglcontextlost` event the browser
 * will NOT restore the WebGL context — even if the underlying GPU recovers.
 * The result is a silently frozen 3D scene that only un-freezes on full page
 * reload. See:
 *   - https://developer.mozilla.org/en-US/docs/Web/API/WebGLContextEvent
 *   - https://www.khronos.org/webgl/wiki/HandlingContextLost
 *
 * Usage with R3F:
 *
 *   <Canvas onCreated={attachWebglResilience}>
 *     ...
 *   </Canvas>
 *
 * R3F re-uploads its own GPU resources (geometries, materials, textures it
 * created) when the context is restored, so for the common case no extra
 * work is required after preventDefault(). App-managed GPU resources held
 * outside R3F's reconciler would still need manual re-upload.
 *
 * preventDefault() only *requests* restoration. Under real GPU pressure the
 * browser may never send `webglcontextrestored` (seen live: a loss counted
 * as recovered="false" with no recovered="true", and a canvas that stayed
 * dead until reload). Pass `onRestoreTimeout` to find out when that
 * happens, and remount the Canvas there: a new canvas gets a new context.
 */
import type { RootState } from '@react-three/fiber';
import type { WebglContextLossReport } from '@shared/telemetry';

const ATTACHED_FLAG = '__webglResilienceAttached';

interface FlaggedCanvas extends HTMLCanvasElement {
  [ATTACHED_FLAG]?: boolean;
}

export interface WebglResilienceOptions {
  /** Optional callback fired when the GL context is lost (after preventDefault). */
  onLost?: (event: WebGLContextEvent) => void;
  /** Optional callback fired when the GL context is restored. */
  onRestored?: () => void;
  /**
   * Optional callback fired when a lost context has not been restored within
   * `restoreTimeoutMs`. The context is then assumed dead for good; remounting
   * the Canvas (e.g. by changing its `key`) is the usual recovery.
   */
  onRestoreTimeout?: () => void;
  /** How long to wait for `webglcontextrestored`. Default 5000 ms. */
  restoreTimeoutMs?: number;
  /** Scene and device context added to every loss report. Read at report time. */
  getReportContext?: () => Omit<WebglContextLossReport, 'recovered' | 'lossCount'>;
}

type ReportContext = Omit<WebglContextLossReport, 'recovered' | 'lossCount'>;

let sessionLossCount = 0;

/** Every webglcontextlost seen in this page session, across canvases. */
export function getSessionContextLossCount(): number {
  return sessionLossCount;
}

export function resetContextLossCountForTests(): void {
  sessionLossCount = 0;
}

export function buildContextLossReport(recovered: boolean, ctx: ReportContext = {}): WebglContextLossReport {
  const report: Record<string, unknown> = { recovered, lossCount: sessionLossCount };
  for (const [key, value] of Object.entries(ctx)) {
    if (value === undefined) continue;
    report[key] = key === 'renderer' && typeof value === 'string' ? value.slice(0, 200) : value;
  }
  return report as WebglContextLossReport;
}

export const DEFAULT_RESTORE_TIMEOUT_MS = 5000;

/**
 * Handle returned by {@link attachWebglResilience}. Call `markDisposing()`
 * before tearing the canvas down yourself: the loss event that disposal
 * produces is then ignored (not counted, not reported, no restore timer).
 */
export interface WebglResilienceHandle {
  markDisposing: () => void;
  /** Marks disposing and clears any pending restore timer. */
  detach: () => void;
}

/**
 * Attach `webglcontextlost`/`webglcontextrestored` handlers to the Canvas's
 * underlying DOM element. Safe to call multiple times — listeners are only
 * attached once per canvas element.
 *
 * Designed to be used directly as a Canvas `onCreated` prop:
 *
 *   <Canvas onCreated={attachWebglResilience} />
 *
 * Or wrapped to pass custom callbacks:
 *
 *   <Canvas onCreated={(state) => attachWebglResilience(state, { onLost })} />
 */
export function attachWebglResilience(
  state: RootState,
  options: WebglResilienceOptions = {},
): WebglResilienceHandle {
  const canvas = state.gl.domElement as FlaggedCanvas;
  let disposing = false;
  let restoreTimer: ReturnType<typeof setTimeout> | undefined;
  const handle: WebglResilienceHandle = {
    markDisposing: () => {
      disposing = true;
    },
    detach: () => {
      disposing = true;
      clearTimeout(restoreTimer);
    },
  };
  if (canvas[ATTACHED_FLAG]) return handle;
  canvas[ATTACHED_FLAG] = true;

  // Track loss/restore pairs so the telemetry counter can report whether
  // the context actually came back vs. stayed dead. Bound to this canvas.
  let outstandingLoss = false;
  const { onRestoreTimeout, restoreTimeoutMs = DEFAULT_RESTORE_TIMEOUT_MS } = options;
  const safeContext = (): ReportContext => {
    try {
      return options.getReportContext?.() ?? {};
    } catch {
      return {};
    }
  };

  canvas.addEventListener('webglcontextlost', (event) => {
    // A loss we caused ourselves (canvas removed from the DOM, or the scene
    // unmounting) is not a GPU failure: ignore it entirely.
    if (disposing || !canvas.isConnected) {
      event.preventDefault();
      return;
    }
    // Critical: tells the browser we want to recover. Without this the
    // context will NEVER be restored by the UA.
    event.preventDefault();
    sessionLossCount += 1;
    outstandingLoss = true;
    if (onRestoreTimeout) {
      clearTimeout(restoreTimer);
      restoreTimer = setTimeout(() => {
        if (!outstandingLoss || disposing) return;
        console.warn(`[webgl] context not restored after ${restoreTimeoutMs} ms — giving up on it`);
        onRestoreTimeout();
      }, restoreTimeoutMs);
    }
    console.warn('[webgl] context lost — recovery requested');
    options.onLost?.(event as WebGLContextEvent);
    // Fire-and-forget telemetry: increments
    // scrummonsters_webgl_context_loss_total{recovered="false"}. The
    // counterpart restored=true ping fires from the restore handler.
    reportContextLoss(buildContextLossReport(false, safeContext()));
  });

  canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(restoreTimer);
    // eslint-disable-next-line no-console
    console.info('[webgl] context restored');
    // R3F re-uploads its managed resources automatically. App-managed
    // GPU resources (raw textures/buffers held outside the reconciler)
    // would need to be re-created here.
    options.onRestored?.();
    if (outstandingLoss) {
      outstandingLoss = false;
      reportContextLoss(buildContextLossReport(true, safeContext()));
    }
  });
  return handle;
}

/**
 * Fire-and-forget POST to /api/telemetry/webgl-context-loss. Failures
 * are swallowed deliberately — telemetry must never throw into render.
 */
function reportContextLoss(body: WebglContextLossReport): void {
  try {
    fetch('/api/telemetry/webgl-context-loss', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
      credentials: 'omit',
    }).catch(() => {
      /* swallow */
    });
  } catch {
    /* swallow */
  }
}
