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
    right: 1, // Row 1 too, mirrored. Row 2 mixes in back views and attack poses on the older sheets
    up: 3     // Row 3: Walk Up + Combat (frames 12-15)
  }
};

/**
 * Row 1 is used for walking both left and right. Most sheets draw it facing
 * right, these classes facing left; it is mirrored when that is the wrong way.
 */
const LEFT_ROW_FACES_LEFT: ReadonlySet<AvatarClass> = new Set<AvatarClass>(['bard', 'rogue', 'wizard']);

/** Skips side frames that face the other way (oathbreaker, two) or away from us (monk, one). */
const FIRST_SIDE_FRAME: Partial<Record<AvatarClass, number>> = { oathbreaker: 2, monk: 1 };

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

  const walkingSideways =
    animation === 'walk' && isMoving && (direction === 'left' || direction === 'right');
  const firstCol = walkingSideways ? (FIRST_SIDE_FRAME[avatarClass] ?? 0) : 0;

  // Determine which animation config to use (memoized so the clock effect
  // only restarts when the animation actually changes)
  const animConfig = useMemo(() => {
    let config = SPRITE_CONFIG.animations[animation];

    // For walk animation, use direction-specific row and frames
    if (animation === 'walk' && isMoving) {
      config = {
        ...config,
        row: SPRITE_CONFIG.directions[direction],
        frames: direction === 'up' ? 1 : 4 - firstCol // Row 3 only has 1 walk frame (frame 12)
      };
    } else if (animation === 'walk' && !isMoving) {
      // If not moving, show idle (first frame of walk cycle)
      config = SPRITE_CONFIG.animations.idle;
    }

    return config;
  }, [animation, direction, isMoving, firstCol]);

  // Reduced animations hold the decorative idle cycle on its first frame.
  const freezeIdle = reducedMotion && animConfig === SPRITE_CONFIG.animations.idle;

  // Calculate current frame position in sprite sheet
  const getCurrentSpriteFrame = (): SpriteFrame => {
    const { frameWidth, frameHeight } = SPRITE_CONFIG;
    const row = animConfig.row;
    // A shorter cycle can start one render before currentFrame goes back to 0.
    let col = firstCol + (currentFrame % animConfig.frames);
    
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
  
  const facesLeft = LEFT_ROW_FACES_LEFT.has(avatarClass);
  // Standing and fighting poses face the front or differ per sheet, so only walking right is mirrored.
  const shouldFlip = direction === 'left' ? !facesLeft : walkingSideways && facesLeft;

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