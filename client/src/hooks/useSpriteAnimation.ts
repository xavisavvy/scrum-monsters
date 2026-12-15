import { useState, useEffect, useRef, useMemo } from 'react';
import { AvatarClass } from '@/lib/gameTypes';
import { useAudio } from '@/lib/stores/useAudio';
import { subscribeSpriteClock } from '@/lib/animation/spriteClock';
import { useQuality } from '@/lib/settings/qualitySettings';

export type SpriteDirection = 'down' | 'left' | 'right' | 'up';
export type SpriteAnimation = 'idle' | 'walk' | 'attack' | 'cast' | 'death' | 'victory';

interface SpriteConfig {
  frameWidth: number;
  frameHeight: number;
  animations: {
    [key in SpriteAnimation]: {
      row: number;
      frames: number;
      speed: number; // milliseconds per frame
      loop?: boolean;
    };
  };
  directions: {
    [key in SpriteDirection]: number; // row index for directional walk cycles
  };
}

// Configuration for sprite sheet layout (actual images are 256x256 with 4x4 grid)
const SPRITE_CONFIG: SpriteConfig = {
  frameWidth: 64, // Each frame is 64px wide (256/4)
  frameHeight: 64, // Each frame is 64px tall (256/4)
  animations: {
    idle: { row: 0, frames: 2, speed: 800, loop: true }, // Frames 0-1: Idle breathing cycle
    walk: { row: 0, frames: 4, speed: 200, loop: true }, // Will be overridden by direction
    attack: { row: 3, frames: 1, speed: 150, loop: false }, // Frame 13: Attack action
    cast: { row: 3, frames: 1, speed: 200, loop: false }, // Frame 14: Cast action
    death: { row: 3, frames: 1, speed: 400, loop: false }, // Frame 15: Damage/Death
    victory: { row: 0, frames: 1, speed: 1000, loop: false } // Use idle pose for victory
  },
  directions: {
    down: 0,  // Row 0: Idle + Walk Down (frames 0-3)
    left: 1,  // Row 1: Walk Left (frames 4-7)
    right: 2, // Row 2: Walk Right (frames 8-11)
    up: 3     // Row 3: Walk Up + Combat (frames 12-15)
  }
};

interface UseSpriteAnimationProps {
  avatarClass: AvatarClass;
  animation: SpriteAnimation;
  direction?: SpriteDirection;
  isMoving?: boolean;
}

interface SpriteFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function useSpriteAnimation({
  avatarClass,
  animation,
  direction = 'down',
  isMoving = false
}: UseSpriteAnimationProps) {
  const [currentFrame, setCurrentFrame] = useState(0);
  const [isAnimationComplete, setIsAnimationComplete] = useState(false);
  const startRef = useRef(0);
  const lastFrameRef = useRef(0);

  // Audio system for walking sounds (selectors: no re-render on unrelated audio writes)
  const startWalkingSound = useAudio((s) => s.startWalkingSound);
  const stopWalkingSound = useAudio((s) => s.stopWalkingSound);
  const reducedMotion = useQuality((s) => s.animations) === 'reduced';

  // Get sprite sheet URL from organized directory
  const spriteSheetUrl = `/images/sprites/${avatarClass}.png`;

  // Determine which animation config to use (memoized so the clock effect
  // only restarts when the animation actually changes)
  const animConfig = useMemo(() => {
    let config = SPRITE_CONFIG.animations[animation];

    // For walk animation, use direction-specific row and frames
    if (animation === 'walk' && isMoving) {
      config = {
        ...config,
        row: SPRITE_CONFIG.directions[direction],
        frames: direction === 'up' ? 1 : 4 // Row 3 only has 1 walk frame (frame 12)
      };
    } else if (animation === 'walk' && !isMoving) {
      // If not moving, show idle (first frame of walk cycle)
      config = SPRITE_CONFIG.animations.idle;
    }

    return config;
  }, [animation, direction, isMoving]);

  // Reduced animations hold the decorative idle cycle on its first frame.
  const freezeIdle = reducedMotion && animConfig === SPRITE_CONFIG.animations.idle;

  // Calculate current frame position in sprite sheet
  const getCurrentSpriteFrame = (): SpriteFrame => {
    const { frameWidth, frameHeight } = SPRITE_CONFIG;
    const row = animConfig.row;
    let col = currentFrame;
    
    // For specific combat actions, use fixed column positions
    if (animation === 'attack') {
      col = 1; // Frame 13 (row 3, col 1)
    } else if (animation === 'cast') {
      col = 2; // Frame 14 (row 3, col 2)
    } else if (animation === 'death') {
      col = 3; // Frame 15 (row 3, col 3)
    }
    
    // Simplified frame calculation debug
    if (col > 3 || row > 3) {
      console.warn(`⚠️ Frame out of bounds: ${avatarClass} col=${col} row=${row}`);
    }

    return {
      x: col * frameWidth,
      y: row * frameHeight,
      width: frameWidth,
      height: frameHeight
    };
  };

  // Animation: driven by the one shared sprite clock
  useEffect(() => {
    startRef.current = performance.now();
    lastFrameRef.current = 0;
    setCurrentFrame(0);
    setIsAnimationComplete(false);

    if (freezeIdle) return;

    const unsubscribe = subscribeSpriteClock((now) => {
      const index = Math.floor((now - startRef.current) / animConfig.speed);
      if (animConfig.loop) {
        const frame = index % animConfig.frames;
        if (frame !== lastFrameRef.current) {
          lastFrameRef.current = frame;
          setCurrentFrame(frame);
        }
        return;
      }
      const frame = Math.min(index, animConfig.frames - 1);
      if (frame !== lastFrameRef.current) {
        lastFrameRef.current = frame;
        setCurrentFrame(frame);
      }
      if (index >= animConfig.frames) {
        setIsAnimationComplete(true);
        unsubscribe();
      }
    });
    return unsubscribe;
  }, [animConfig, freezeIdle]);

  // Handle walking sound based on animation and movement state
  useEffect(() => {
    if (animation === 'walk' && isMoving) {
      startWalkingSound();
    } else {
      stopWalkingSound();
    }

    // Cleanup: stop walking sound when component unmounts
    return () => {
      stopWalkingSound();
    };
  }, [animation, isMoving, startWalkingSound, stopWalkingSound]);

  const spriteFrame = getCurrentSpriteFrame();
  
  // Both "left" (row 1) and "right" (row 2) sprite-sheet rows actually
  // contain right-facing frames (artwork inconsistency — the row-1 frames
  // were never re-drawn facing left). Flip horizontally when moving left
  // so the sprite faces its direction of travel instead of moonwalking.
  // Earlier code had this backwards (`direction === 'right'`), which made
  // right-walk double-mirror and look like moonwalking-left.
  const shouldFlip = direction === 'left';

  return {
    spriteSheetUrl,
    spriteFrame,
    shouldFlip,
    isAnimationComplete,
    frameSize: {
      width: SPRITE_CONFIG.frameWidth,
      height: SPRITE_CONFIG.frameHeight
    }
  };
}