import React, { useCallback, useState, Suspense } from 'react';
import { Canvas, type RootState } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import { attachWebglResilience } from '@/lib/utils/webglResilience';
import * as THREE from 'three';

// TavernLighting co-located here — zero props, no external deps; only used inside this scene.
function TavernLighting() {
  const particlesRef = React.useRef<THREE.Points>(null);

  const particles = React.useMemo(() => {
    const particleCount = 50;
    const positions = new Float32Array(particleCount * 3);

    for (let i = 0; i < particleCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 20; // X
      positions[i * 3 + 1] = Math.random() * 8; // Y
      positions[i * 3 + 2] = (Math.random() - 0.5) * 10; // Z
    }

    return positions;
  }, []);

  React.useEffect(() => {
    let frame = 0;
    const animateParticles = () => {
      if (particlesRef.current) {
        // Optional chain: geometry is a THREE.Points property (not present in DOM mock env)
        const posAttr = particlesRef.current.geometry?.attributes?.position;
        if (posAttr) {
          const positions = posAttr.array as Float32Array;
          for (let i = 0; i < positions.length; i += 3) {
            positions[i + 1] += Math.sin(Date.now() * 0.001 + positions[i]) * 0.01;
          }
          posAttr.needsUpdate = true;
        }
      }
      frame = requestAnimationFrame(animateParticles);
    };

    animateParticles();
    // Without this every unmount (including a context-loss remount) leaves a
    // loop running for the life of the page.
    return () => cancelAnimationFrame(frame);
  }, []);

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

/**
 * How many times a dead WebGL context is replaced by remounting the Canvas
 * before the (purely decorative) scene is dropped for the rest of the visit.
 */
export const MAX_CONTEXT_REMOUNTS = 2;

// dpr is owned inside this component — never a controlled prop-receiver.
// PerformanceMonitor adjusting dpr re-renders only TavernScene, not Lobby.
// The WebGL context is NOT re-created because dpr is internal state, not a prop.
export const TavernScene = React.memo(function TavernScene({ isMobile }: { isMobile: boolean }) {
  const [dpr, setDpr] = useState<number>(Math.min(window.devicePixelRatio, 2));
  // Bumped when a lost context is never restored: a new key mounts a new
  // <canvas>, which gets a new WebGL context.
  const [canvasGeneration, setCanvasGeneration] = useState(0);

  const handleCreated = useCallback((state: RootState) => {
    attachWebglResilience(state, {
      onRestoreTimeout: () => setCanvasGeneration((g) => g + 1),
    });
  }, []);

  if (canvasGeneration > MAX_CONTEXT_REMOUNTS) return null;

  return (
    <Canvas
      key={canvasGeneration}
      camera={{ position: [0, 2, 8], fov: 120 }}
      style={{ width: '100%', height: '100%', touchAction: 'none' }}
      dpr={dpr}
      gl={{ antialias: !isMobile, alpha: true }}
      onCreated={handleCreated}
    >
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
