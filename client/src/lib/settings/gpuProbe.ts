import type { QualityLevel } from './qualitySettings';

export type GpuClass = 'integrated' | 'discrete' | 'apple' | 'unknown';

const MAX_RENDERER_LENGTH = 200;
const SESSION_KEY = 'scrum-monsters-gpu-renderer';

export function classifyRenderer(renderer: string | null | undefined): GpuClass {
  if (!renderer) return 'unknown';
  const r = renderer.toLowerCase();
  if (/apple (m\d|gpu)|metal renderer: apple/.test(r)) return 'apple';
  // Discrete is tested before the AMD integrated patterns so "Radeon RX" never lands there.
  if (/nvidia|geforce|quadro|radeon (rx|pro)|\brx \d{3,4}|arc a\d/.test(r)) return 'discrete';
  if (
    /intel.*(hd|uhd|iris|graphics)/.test(r) ||
    /radeon\(tm\) graphics/.test(r) ||
    /vega \d+/.test(r) ||
    /mali|adreno|powervr/.test(r)
  ) {
    return 'integrated';
  }
  return 'unknown';
}

export function guessAutoLevel(input: {
  gpuClass: GpuClass;
  hardwareConcurrency?: number;
  deviceMemory?: number;
}): QualityLevel {
  switch (input.gpuClass) {
    case 'integrated':
      return 'low';
    case 'apple':
    case 'discrete':
      return 'high';
  }
  const { hardwareConcurrency, deviceMemory } = input;
  if (
    (typeof hardwareConcurrency === 'number' && hardwareConcurrency <= 4) ||
    (typeof deviceMemory === 'number' && deviceMemory <= 4)
  ) {
    return 'low';
  }
  return 'medium';
}

export function readRendererFromContext(
  gl: WebGLRenderingContext | WebGL2RenderingContext | null | undefined,
): string | null {
  if (!gl) return null;
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const value = ext
      ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER);
    if (typeof value !== 'string' || value === '') return null;
    return value.slice(0, MAX_RENDERER_LENGTH);
  } catch {
    return null;
  }
}

let cached: string | null | undefined;

export function probeRenderer(): string | null {
  if (cached !== undefined) return cached;
  if (typeof document === 'undefined') return null;
  try {
    const stored = sessionStorage.getItem(SESSION_KEY);
    if (stored) {
      cached = stored.slice(0, MAX_RENDERER_LENGTH);
      return cached;
    }
  } catch {
    // sessionStorage unavailable
  }
  let renderer: string | null = null;
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl') ??
      canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    renderer = readRendererFromContext(gl);
    // Release the context so the probe never holds one of the browser's few slots.
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    renderer = null;
  }
  cached = renderer;
  if (renderer) {
    try {
      sessionStorage.setItem(SESSION_KEY, renderer);
    } catch {
      // ignore
    }
  }
  return renderer;
}
