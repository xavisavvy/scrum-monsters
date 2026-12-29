import React, { useCallback, useState, Suspense } from 'react';
import { Canvas, useFrame, useThree, type RootState } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import { toast } from 'sonner';
import { attachWebglResilience, getSessionContextLossCount, type WebglResilienceHandle } from '@/lib/utils/webglResilience';
import { QUALITY_BUDGETS, useQuality } from '@/lib/settings/qualitySettings';
import { classifyRenderer, readRendererFromContext } from '@/lib/settings/gpuProbe';
import { makeFireflies, placeFireflies } from '@/lib/utils/fireflies';
import { useGameState } from '@/lib/stores/useGameState';
import * as THREE from 'three';

const PARTICLES = 50;

// TavernLighting co-located here — zero props, no external deps; only used inside this scene.
function TavernLighting() {
  const particlesRef = React.useRef<THREE.Points>(null);
  const [flies] = useState(() => makeFireflies(PARTICLES));
  const [particles] = useState(() => new Float32Array(PARTICLES * 3));

  useFrame(({ camera, clock }) => {
    const points = particlesRef.current;
    const posAttr = points?.geometry?.attributes?.position;
    if (!posAttr || !(camera instanceof THREE.PerspectiveCamera)) return;
    // The lights are placed in the camera's own space, so they follow its tilt.
    points.frustumCulled = false; // they always fill the view
    points.position.copy(camera.position);
    points.quaternion.copy(camera.quaternion);
    placeFireflies(flies, posAttr.array as Float32Array, camera, clock.elapsedTime);
    posAttr.needsUpdate = true;
  });

  return (
    <points ref={particlesRef}>
      <bufferGeometry>
        {/* R3F v9 constructs THREE.BufferAttribute from `args` (array,
            itemSize); count is derived from them. */}
        <bufferAttribute attach="attributes-position" args={[particles, 3]} />
      </bufferGeometry>
      <pointsMaterial
        color="#ffaa44"
        size={0.1}
        transparent
        opacity={0.6}
        alphaTest={0.1}
      />
    </points>
  );
}

// Drives demand-mode rendering at a fixed rate (Low quality caps at 30 FPS).
function FrameCap({ hz }: { hz: number }) {
  const invalidate = useThree((s) => s.invalidate);
  React.useEffect(() => {
    if (hz >= 60) return;
    const id = setInterval(() => invalidate(), 1000 / hz);
    return () => clearInterval(id);
  }, [hz, invalidate]);
  return null;
}

let stepDownNoticeShown = false;

/** Test hook: the notice is once per page session. */
export function resetStepDownNoticeForTests(): void {
  stepDownNoticeShown = false;
}

function handleLost(): void {
  if (getSessionContextLossCount() < 2 || stepDownNoticeShown) return;
  stepDownNoticeShown = true;
  useQuality.getState().forceLowReduced();
  toast.warning('Graphics reset to Low', {
    description:
      'Your device lost its graphics canvas twice, so the game now runs at Low quality with Reduced animations.',
    duration: 6000,
    action: { label: 'Open Settings', onClick: () => useQuality.getState().setSettingsOpen(true) },
  });
}

/**
 * How many times a dead WebGL context is replaced by remounting the Canvas
 * before the (purely decorative) scene is dropped for the rest of the visit.
 */
export const MAX_CONTEXT_REMOUNTS = 2;

// dpr is owned inside this component — never a controlled prop-receiver.
// PerformanceMonitor adjusting dpr re-renders only TavernScene, not Lobby.
// The WebGL context is NOT re-created because dpr is internal state, not a prop.
export const TavernScene = React.memo(function TavernScene({
  isMobile,
  active = true,
}: {
  isMobile: boolean;
  /** False while the scene is out of sight (a phone lobby tab): nothing is drawn. */
  active?: boolean;
}) {
  const [dpr, setDpr] = useState<number>(Math.min(window.devicePixelRatio, 2));
  // Bumped when a lost context is never restored: a new key mounts a new
  // <canvas>, which gets a new WebGL context.
  const [canvasGeneration, setCanvasGeneration] = useState(0);

  const maxHz = useQuality((s) => QUALITY_BUDGETS[s.effectiveLevel].maxHz);
  const rendererRef = React.useRef<string | null>(null);
  const resilienceRef = React.useRef<WebglResilienceHandle | null>(null);

  // Unmounting tears the GL context down on purpose; flag it before R3F does
  // so that loss is not mistaken for a GPU failure (55.1-PERF-TRACE F9).
  React.useLayoutEffect(
    () => () => {
      resilienceRef.current?.detach();
    },
    [],
  );

  const handleCreated = useCallback((state: RootState) => {
    try {
      const ctx = (state.gl as { getContext?: () => unknown }).getContext?.();
      rendererRef.current = readRendererFromContext(ctx as never);
    } catch {
      rendererRef.current = null;
    }
    // A remounted canvas replaces the old one: retire the old handle first.
    resilienceRef.current?.detach();
    resilienceRef.current = attachWebglResilience(state, {
      onRestoreTimeout: () => setCanvasGeneration((g) => g + 1),
      onLost: handleLost,
      getReportContext: () => {
        const lobby = useGameState.getState().currentLobby;
        const nav = navigator as Navigator & { deviceMemory?: number };
        const renderer = rendererRef.current ?? undefined;
        return {
          renderer,
          gpuClass: classifyRenderer(renderer),
          phase: lobby?.gamePhase ?? 'unknown',
          players: lobby?.players?.length ?? 0,
          deviceMemory: nav.deviceMemory,
          hardwareConcurrency: nav.hardwareConcurrency,
          quality: useQuality.getState().effectiveLevel,
        };
      },
    });
  }, []);

  if (canvasGeneration > MAX_CONTEXT_REMOUNTS) return null;

  return (
    <Canvas
      key={canvasGeneration}
      frameloop={!active ? 'never' : maxHz < 60 ? 'demand' : 'always'}
      camera={{ position: [0, 2, 8], fov: 120 }}
      style={{ width: '100%', height: '100%', touchAction: 'none' }}
      dpr={dpr}
      gl={{ antialias: !isMobile, alpha: true }}
      onCreated={handleCreated}
    >
      {active && <FrameCap hz={maxHz} />}
      <PerformanceMonitor
        onDecline={() => setDpr((d) => Math.max(d - 0.5, 1))}
        onIncline={() => setDpr((d) => Math.min(d + 0.5, 2))}
      >
        <Suspense fallback={null}>
          <TavernLighting />
        </Suspense>
      </PerformanceMonitor>
    </Canvas>
  );
});
