import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useGameState } from '@/lib/stores/useGameState';

// Fixed 16:9 world dimensions - this creates consistent gameplay across all devices
export const WORLD_WIDTH = 1920;
export const WORLD_HEIGHT = 1080;
export const WORLD_ASPECT_RATIO = WORLD_WIDTH / WORLD_HEIGHT;

export interface ViewportPosition {
  x: number;
  y: number;
}

export interface ViewportDimensions {
  width: number;
  height: number;
}

export interface ViewportState {
  // World dimensions (fixed 16:9)
  worldWidth: number;
  worldHeight: number;
  
  // Current viewport dimensions (actual screen space)
  viewportWidth: number;
  viewportHeight: number;
  
  // Camera position in world coordinates
  cameraX: number;
  cameraY: number;
  
  // Scale factor for rendering
  scale: number;
  
  // Conversion functions
  worldToScreen: (worldX: number, worldY: number) => { x: number; y: number };
  screenToWorld: (screenX: number, screenY: number) => { x: number; y: number };
  
  // Camera control
  setCameraTarget: (worldX: number, worldY: number) => void;
}

export function useViewport(): ViewportState {
  // Narrow selectors: only the current player's own position drives the camera.
  const playerId = useGameState(s => s.currentPlayer?.id);
  const playerPosX = useGameState(s => (s.currentPlayer ? s.currentLobby?.playerPositions?.[s.currentPlayer.id]?.x : undefined));
  const playerPosY = useGameState(s => (s.currentPlayer ? s.currentLobby?.playerPositions?.[s.currentPlayer.id]?.y : undefined));
  const [viewportDimensions, setViewportDimensions] = useState<ViewportDimensions>({
    width: window.innerWidth,
    height: window.innerHeight,
  });
  const [cameraPosition, setCameraPosition] = useState<ViewportPosition>({ x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 });
  const animationFrameRef = useRef<number | undefined>(undefined);
  const targetCameraPosition = useRef<ViewportPosition>({ x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 });

  // Update viewport dimensions on window resize
  useEffect(() => {
    const handleResize = () => {
      setViewportDimensions({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Calculate scale factor - the game world should fit in the viewport
  const scale = Math.min(
    viewportDimensions.width / WORLD_WIDTH,
    viewportDimensions.height / WORLD_HEIGHT
  );

  // Smooth camera movement with easing. The rAF loop only runs while the camera is
  // still easing toward its target: it stops once the camera is within 0.5 px and
  // setCameraTarget restarts it (perf trace F5).
  const cameraRef = useRef<ViewportPosition>(cameraPosition);
  const animatingRef = useRef(false);
  const mountedRef = useRef(true);

  const startCameraLoop = useCallback(() => {
    if (animatingRef.current || !mountedRef.current) return;
    animatingRef.current = true;
    const animate = () => {
      animationFrameRef.current = undefined;
      const current = cameraRef.current;
      const target = targetCameraPosition.current;
      const easeAmount = 0.08; // Lower = smoother, higher = snappier

      const deltaX = target.x - current.x;
      const deltaY = target.y - current.y;

      // Close enough: snap to the target and stop the loop.
      if (Math.abs(deltaX) < 0.5 && Math.abs(deltaY) < 0.5) {
        animatingRef.current = false;
        if (current.x !== target.x || current.y !== target.y) {
          cameraRef.current = target;
          setCameraPosition(target);
        }
        return;
      }

      const next = { x: current.x + deltaX * easeAmount, y: current.y + deltaY * easeAmount };
      cameraRef.current = next;
      setCameraPosition(next);
      animationFrameRef.current = requestAnimationFrame(animate);
    };
    animationFrameRef.current = requestAnimationFrame(animate);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    startCameraLoop();
    return () => {
      mountedRef.current = false;
      animatingRef.current = false;
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = undefined;
      }
    };
  }, [startCameraLoop]);

  // Convert world coordinates to screen coordinates
  const worldToScreen = useCallback((worldX: number, worldY: number) => {
    const screenX = (worldX - cameraPosition.x) * scale + viewportDimensions.width / 2;
    const screenY = (worldY - cameraPosition.y) * scale + viewportDimensions.height / 2;
    
    return { x: screenX, y: screenY };
  }, [cameraPosition, scale, viewportDimensions]);

  // Convert screen coordinates to world coordinates
  const screenToWorld = useCallback((screenX: number, screenY: number) => {
    const worldX = (screenX - viewportDimensions.width / 2) / scale + cameraPosition.x;
    const worldY = (screenY - viewportDimensions.height / 2) / scale + cameraPosition.y;
    
    return { x: worldX, y: worldY };
  }, [cameraPosition, scale, viewportDimensions]);

  // Set camera target with bounds checking
  const setCameraTarget = useCallback((worldX: number, worldY: number) => {
    // Calculate visible world area at current scale
    const visibleWorldWidth = viewportDimensions.width / scale;
    const visibleWorldHeight = viewportDimensions.height / scale;
    
    // Clamp camera to world boundaries
    const clampedX = Math.max(
      visibleWorldWidth / 2,
      Math.min(WORLD_WIDTH - visibleWorldWidth / 2, worldX)
    );
    const clampedY = Math.max(
      visibleWorldHeight / 2,
      Math.min(WORLD_HEIGHT - visibleWorldHeight / 2, worldY)
    );
    
    targetCameraPosition.current = { x: clampedX, y: clampedY };
    startCameraLoop();
  }, [scale, viewportDimensions, startCameraLoop]);

  // Follow current player's position
  useEffect(() => {
    if (playerId && playerPosX !== undefined && playerPosY !== undefined) {
      // Convert player position from percentage to world coordinates (Site 5 — percentToWorld, no clamp)
      const { x: worldX, y: worldY } = percentToWorld(playerPosX, playerPosY, WORLD_WIDTH, WORLD_HEIGHT);

      setCameraTarget(worldX, worldY);
    }
  }, [playerId, playerPosX, playerPosY, setCameraTarget]);

  // Memoised so consumers' effects (socket listeners, key handlers, intervals) are
  // not rebuilt on renders where nothing in the viewport changed.
  return useMemo(() => ({
    worldWidth: WORLD_WIDTH,
    worldHeight: WORLD_HEIGHT,
    viewportWidth: viewportDimensions.width,
    viewportHeight: viewportDimensions.height,
    cameraX: cameraPosition.x,
    cameraY: cameraPosition.y,
    scale,
    worldToScreen,
    screenToWorld,
    setCameraTarget,
  }), [viewportDimensions, cameraPosition, scale, worldToScreen, screenToWorld, setCameraTarget]);
}

/**
 * Convert world coordinates to percent wire format.
 * Always clamps result to [0, 100] — use this for ALL socket emits.
 *
 * BEHAVIOR CHANGE (MAINT-10): Sites 2 (PlayerController:180-185) and 4
 * (PlayerController:553-558) previously did NOT clamp before emitting
 * projectile coordinates. Adopting this helper canonicalizes them — out-of-
 * bounds coordinates are clamped to [0,100] before wire emission.
 * This is intentional: out-of-bounds coords are physically impossible in
 * normal gameplay, and the old unclamped behavior was inconsistent with
 * Site 3 (movement loop), which already clamped.
 */
export function worldToPercent(
  worldX: number,
  worldY: number,
  worldWidth: number,
  worldHeight: number,
): { x: number; y: number } {
  return {
    x: Math.max(0, Math.min(100, (worldX / worldWidth) * 100)),
    y: Math.max(0, Math.min(100, (worldY / worldHeight) * 100)),
  };
}

/**
 * Convert percent wire coordinates to world coordinates.
 * Does NOT clamp — trusts server-provided values.
 *
 * Site 1 (PlayerController:71-76) pre-clamps inputs to [0,100] at the call
 * site as a defensive guard; that pre-clamp may be retained there — this
 * helper intentionally omits it.
 */
export function percentToWorld(
  percentX: number,
  percentY: number,
  worldWidth: number,
  worldHeight: number,
): { x: number; y: number } {
  return {
    x: (percentX / 100) * worldWidth,
    y: (percentY / 100) * worldHeight,
  };
}