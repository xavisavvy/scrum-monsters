import React, { useEffect, useState, useCallback, useRef } from 'react';
import { PlayerCharacter, PlayerPosition, Projectile } from './PlayerCharacter';
import { ProjectileSystem } from './ProjectileSystem';
import { canAdmitOther } from '@/lib/projectiles/projectileBudget';
import { getQualityBudget } from '@/lib/settings/qualitySettings';
import { MobileControls } from './MobileControls';
import { isOverlayKeyEvent } from '@/lib/utils/overlayKeys';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SettingsSection } from '@/components/ui/SettingsSection';
import { useGameState } from '@/lib/stores/useGameState';
import { useShallow } from 'zustand/react/shallow';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useAudio } from '@/lib/stores/useAudio';
import { AvatarClass } from '@/lib/gameTypes';
import type { RingAttack, RingAttackProjectile } from '@shared/gameEvents';
import { AVATAR_CLASSES } from '@shared/gameEvents';
import { DownedOverlay } from './DownedOverlay';
import { SpriteDirection } from '@/hooks/useSpriteAnimation';
import { useViewport, worldToPercent, percentToWorld } from '@/lib/hooks/useViewport';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { avatarScreenCenter } from './avatarPlacement';
import { isOwnEffectLive, useOwnEffect } from '@/lib/hooks/useOwnEffect';
import { EFFECT_UI } from '@/lib/bossMechanicsUi';

// Stable no-op callbacks for remote avatars, so memo(PlayerCharacter) holds (perf trace F6).
const NOOP = () => {};

const MOVEMENT_KEYS = ['ArrowLeft', 'KeyA', 'ArrowRight', 'KeyD', 'ArrowUp', 'KeyW', 'ArrowDown', 'KeyS'];

/** Q is the Cleric's heal, the one special that silence blocks (Phase 59 D-08). */
function isSpecialSilenced(avatar: AvatarClass): boolean {
  return avatar === 'cleric' && isOwnEffectLive('silenced');
}

/**
 * Returns `next` with every entry whose x/y match `prev` replaced by the previous
 * object, or `prev` itself when nothing changed. A remote avatar's position prop
 * then only changes when that player actually moved (perf trace F6).
 */
export function stabilizePositions(
  prev: Record<string, { x: number; y: number }>,
  next: Record<string, { x: number; y: number }>,
): Record<string, { x: number; y: number }> {
  const nextIds = Object.keys(next);
  let changed = nextIds.length !== Object.keys(prev).length;
  const merged: Record<string, { x: number; y: number }> = {};
  for (const id of nextIds) {
    const old = prev[id];
    if (old && old.x === next[id].x && old.y === next[id].y) {
      merged[id] = old;
    } else {
      merged[id] = next[id];
      changed = true;
    }
  }
  return changed ? merged : prev;
}

interface PlayerControllerProps {
  // Remove containerWidth/Height - viewport system handles this
  /**
   * Callback invoked with all player positions (current + others) whenever positions change.
   * @important Callers must wrap this in `useCallback` for React.memo to bail out on parent
   * re-renders. An inline function here creates a new reference every render, defeating memo.
   */
  onPlayerPositionsUpdate?: (positions: Record<string, { x: number, y: number }>) => void;
}

export const PlayerController = React.memo(function PlayerController({ onPlayerPositionsUpdate }: PlayerControllerProps) {
  // Field-scoped selectors — re-render only when these specific fields change (MAINT-06)
  // boss is intentionally excluded so boss-HP updates do not re-render this component
  const currentPlayer = useGameState(useShallow(s => s.currentPlayer ? {
    id: s.currentPlayer.id,
    team: s.currentPlayer.team,
    avatar: s.currentPlayer.avatar,
    name: s.currentPlayer.name,
  } : null));
  const currentLobby = useGameState(useShallow(s => s.currentLobby ? {
    id: s.currentLobby.id,
    gamePhase: s.currentLobby.gamePhase,
    players: s.currentLobby.players,
    playerPositions: s.currentLobby.playerPositions,
    playerCombatStates: s.currentLobby.playerCombatStates,
  } : null));
  const addAttackAnimation = useGameState(s => s.addAttackAnimation);
  const { emit, socket } = useWebSocket(useShallow(s => ({ emit: s.emit, socket: s.socket })));
  const { playHit } = useAudio(useShallow(s => ({ playHit: s.playHit })));
  const viewport = useViewport();
  const [playerPosition, setPlayerPosition] = useState<PlayerPosition>({ x: 100, y: 100 });
  const [isJumping, setIsJumping] = useState(false);
  const [jumpHeight, setJumpHeight] = useState(0); // Vertical offset for jump animation
  const [projectiles, setProjectiles] = useState<Projectile[]>([]);
  const [bossProjectiles, setBossProjectiles] = useState<Projectile[]>([]);
  const [otherPlayersPositions, setOtherPlayersPositions] = useState<Record<string, { x: number; y: number }>>({});
  const [otherPlayersProjectiles, setOtherPlayersProjectiles] = useState<Projectile[]>([]);
  // Ref mirrors for the socket listeners, which don't re-register when these change.
  const otherPlayersPositionsRef = useRef(otherPlayersPositions);
  useEffect(() => { otherPlayersPositionsRef.current = otherPlayersPositions; }, [otherPlayersPositions]);
  const playerPositionRef = useRef(playerPosition);
  useEffect(() => { playerPositionRef.current = playerPosition; }, [playerPosition]);
  const [keys, setKeys] = useState<Set<string>>(new Set());
  const [showDebugModal, setShowDebugModal] = useState(false);
  // One shot / one special per key press. Refs, not state: the window key listener comes
  // from an effect that doesn't re-run when these change, so state read there went stale
  // and could swallow every later Ctrl press (UAT phase 52, test 11).
  const ctrlHeldRef = useRef(false);
  const qHeldRef = useRef(false);
  const [specialAttackCooldown, setSpecialAttackCooldown] = useState(0);
  const cooldownRef = useRef(0);
  useEffect(() => { cooldownRef.current = specialAttackCooldown; }, [specialAttackCooldown]);
  const [currentDirection, setCurrentDirection] = useState<SpriteDirection>('down');
  // MAINT-11: ref-mirror so movePlayer closure reads the latest direction
  // without adding currentDirection to the movement dep array (which caused
  // the 16ms interval to be recreated on every turn).
  const currentDirectionRef = useRef<SpriteDirection>('down');
  useEffect(() => { currentDirectionRef.current = currentDirection; }, [currentDirection]);
  const [isMoving, setIsMoving] = useState(false);

  const isMobile = useIsMobile();
  // For what is drawn. The key handlers read the live value through isSpecialSilenced.
  const silenced = useOwnEffect('silenced');
  const healSilenced = silenced.active && currentPlayer?.avatar === 'cleric';

  const characterSize = 64;
  const moveSpeed = 5;
  const jumpDuration = 600; // Jump duration in ms

  // Pending landings. A set, because Space in the focused game area reaches two key handlers.
  const jumpTimersRef = useRef(new Set<ReturnType<typeof setTimeout>>());
  const scheduleLanding = useCallback(() => {
    const timer = setTimeout(() => {
      jumpTimersRef.current.delete(timer);
      setIsJumping(false);
      setJumpHeight(0); // Reset jump height when landing
      // Send jumping state to server
      emit('player_jump', { isJumping: false });
    }, jumpDuration);
    jumpTimersRef.current.add(timer);
  }, [emit]);
  // Leaving mid-jump: stop the timers, but still tell the server the jump is over.
  useEffect(() => {
    const timers = jumpTimersRef.current;
    return () => {
      if (timers.size === 0) return;
      timers.forEach(clearTimeout);
      timers.clear();
      emit('player_jump', { isJumping: false });
    };
  }, [emit]);

  // Sync player position from server lobby data (only on initial load)
  useEffect(() => {
    if (currentPlayer && currentLobby?.playerPositions?.[currentPlayer.id]) {
      const serverPos = currentLobby.playerPositions[currentPlayer.id];
      
      // Clamp server positions to valid range and convert to screen coordinates
      const clampedX = Math.max(0, Math.min(100, serverPos.x));
      const clampedY = Math.max(0, Math.min(100, serverPos.y));
      const { x: worldX, y: worldY } = percentToWorld(clampedX, clampedY, viewport.worldWidth, viewport.worldHeight);
      const screenPos = viewport.worldToScreen(worldX, worldY);
      
      const isInitialSync = playerPosition.x === 100 && playerPosition.y === 100; // Default values

      if (isInitialSync) {
        setPlayerPosition({ x: screenPos.x, y: screenPos.y });
      }
    }
    // Only trigger on player/lobby change — playerPosition is intentionally excluded to avoid feedback loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPlayer?.id, currentLobby?.id, viewport, characterSize]);

  // Handle keyboard input
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Prevent game controls when typing in input fields
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        return;
      }

      // An open dialog, popover or menu owns its keys. Tab still closes the controls window.
      if (isOverlayKeyEvent(event)) {
        if (event.code === 'Tab' && (event.target as Element).closest('[data-controls-window]')) {
          event.preventDefault();
          setShowDebugModal(false);
        }
        return;
      }
      
      setKeys(prev => new Set(prev).add(event.code));
      
      // Handle jump
      if (event.code === 'Space' && !isJumping) {
        event.preventDefault();
        setIsJumping(true);
        
        // Send jumping state to server
        emit('player_jump', { isJumping: true });
        
        scheduleLanding();
      }
      
      // Handle emote key (E) - from battle screen
      if (event.code === 'KeyE') {
        event.preventDefault();
        // Trigger emote modal via custom event
        window.dispatchEvent(new CustomEvent('openEmoteModal'));
        return;
      }

      // Handle debug modal toggle with Tab key
      if (event.code === 'Tab') {
        event.preventDefault();
        setShowDebugModal(prev => !prev);
        return;
      }
      
      // Handle shooting with Ctrl keys (single shot per keydown, not continuous)
      // MAINT-14 Site 1: target resolution preserved; shoot body replaced by handleShootAtTarget
      if ((event.code === 'ControlLeft' || event.code === 'ControlRight') && currentPlayer && !ctrlHeldRef.current) {
        ctrlHeldRef.current = true; // Prevent multiple shots while held
        event.preventDefault();

        let targetX: number, targetY: number, targetPlayerId: string | null = null;

        if (currentPlayer.team === 'spectators') {
          // Spectators target nearest dev/qa player
          const nearestPlayer = findNearestTargetPlayer();
          if (nearestPlayer) {
            targetX = nearestPlayer.x;
            targetY = nearestPlayer.y;
            targetPlayerId = nearestPlayer.id;
          } else {
            // Fallback to center if no targets found - use world coordinates
            const centerWorld = viewport.worldToScreen(viewport.worldWidth * 0.5, viewport.worldHeight * 0.4);
            targetX = centerWorld.x;
            targetY = centerWorld.y;
          }
        } else {
          // Dev/QA players shoot toward boss - use world coordinates
          const bossWorld = viewport.worldToScreen(viewport.worldWidth * 0.5, viewport.worldHeight * 0.4);
          targetX = bossWorld.x;
          targetY = bossWorld.y;
        }

        handleShootAtTarget(targetX!, targetY!, targetPlayerId);
      }

      // Handle special attack with Q key (single attack per keydown, with cooldown)
      if (event.code === 'KeyQ' && currentPlayer && !qHeldRef.current && cooldownRef.current <= 0
          && !isSpecialSilenced(currentPlayer.avatar)) {
        qHeldRef.current = true; // Prevent multiple attacks while held
        event.preventDefault();

        // Trigger special attack based on character class
        handleSpecialAttack(currentPlayer.avatar);

        // MAINT-14: startCooldown replaces inline 5000ms ticker (Site 1 of 2)
        startCooldown();
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      // Prevent game controls when typing in input fields
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        return;
      }
      
      setKeys(prev => {
        const newKeys = new Set(prev);
        newKeys.delete(event.code);
        return newKeys;
      });
      
      // Reset Ctrl key state when released to allow next shot
      if (event.code === 'ControlLeft' || event.code === 'ControlRight') {
        ctrlHeldRef.current = false;
      }
      
      // Reset Q key state when released
      if (event.code === 'KeyQ') {
        qHeldRef.current = false;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
    // Keyboard listeners register per jump/viewport change; ctrl/Q state, emit, and special-attack handlers read latest values via closure refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isJumping, jumpDuration, currentPlayer, viewport, playerPosition, characterSize]);

  // Jump physics animation
  useEffect(() => {
    if (!isJumping) {
      setJumpHeight(0);
      return;
    }

    let velocity = 15; // Initial upward velocity
    const gravity = 0.8; // Gravity pulling down
    let currentHeight = 0;
    let animationFrame: number;

    const animateJump = () => {
      velocity -= gravity; // Apply gravity
      currentHeight += velocity; // Update height based on velocity
      
      // Prevent going below ground
      if (currentHeight <= 0) {
        currentHeight = 0;
        velocity = 0;
      }
      
      setJumpHeight(currentHeight);
      
      // Continue animation if still jumping and above ground
      if (isJumping && (currentHeight > 0 || velocity > 0)) {
        animationFrame = requestAnimationFrame(animateJump);
      }
    };

    animationFrame = requestAnimationFrame(animateJump);

    return () => {
      if (animationFrame) {
        cancelAnimationFrame(animationFrame);
      }
    };
  }, [isJumping]);

  // Handle movement based on pressed keys
  // WebSocket listeners for multiplayer features
  useEffect(() => {
    if (!socket) return;

    // Create handler functions that can be properly removed.
    const handleBossRingAttack = ({ projectiles: ringProjectiles }: RingAttack) => {
      // Convert percentage coordinates to world coordinates, then to screen coordinates
      const convertedProjectiles = ringProjectiles.map((proj: RingAttackProjectile) => {
        const targetWorld = { x: (proj.targetX / 100) * viewport.worldWidth, y: (proj.targetY / 100) * viewport.worldHeight };
        const targetScreen = viewport.worldToScreen(targetWorld.x, targetWorld.y);

        // Use projectile's startX/startY as boss position (server sends boss center as 50%, 40%)
        const bossWorld = { x: (proj.startX / 100) * viewport.worldWidth, y: (proj.startY / 100) * viewport.worldHeight };
        const bossScreen = viewport.worldToScreen(bossWorld.x, bossWorld.y);

        return {
          id: proj.id,
          startX: bossScreen.x,
          startY: bossScreen.y,
          targetX: targetScreen.x,
          targetY: targetScreen.y,
          progress: 0,
          emoji: proj.emoji
        };
      });

      setBossProjectiles(convertedProjectiles);
    };

    // players_pos and player_projectile_fired remain `any` until 45-05 types
    // the full socket boundary — their schemas need cross-checking against
    // server emit sites (Phase 45 H5 cluster).
    /* eslint-disable @typescript-eslint/no-explicit-any */
    const handlePlayersPos = ({ positions }: any) => {
      if (!currentPlayer || !positions) return;
      
      // Convert server percentage positions to screen coordinates for all other players
      const otherPositions: Record<string, { x: number; y: number }> = {};
      
      Object.entries(positions).forEach(([playerId, serverPos]) => {
        // Skip our own position
        if (playerId === currentPlayer.id) return;
        
        const worldX = ((serverPos as any).x / 100) * viewport.worldWidth;
        const worldY = ((serverPos as any).y / 100) * viewport.worldHeight;
        const screenPos = viewport.worldToScreen(worldX, worldY);
        
        otherPositions[playerId] = { x: screenPos.x, y: screenPos.y };
      });
      
      setOtherPlayersPositions(prev => stabilizePositions(prev, otherPositions));
      
      // Pass all positions (current player + other players) to parent component.
      // currentPlayer is already guaranteed truthy by the early-return on line 301.
      if (onPlayerPositionsUpdate) {
        const allPositions = {
          ...otherPositions,
          [currentPlayer.id]: { x: playerPosition.x + characterSize / 2, y: playerPosition.y + characterSize / 2 }
        };
        onPlayerPositionsUpdate(allPositions);
      }
    };

    const handlePlayerProjectileFired = ({ playerId, playerName: _playerName, startX, startY, targetX, targetY, emoji, targetPlayerId, projectileId }: any) => {
      if (playerId === currentPlayer?.id) return; // Skip own projectiles

      // Other players' shots are cosmetic: over budget they are dropped before any state update.
      if (!canAdmitOther(getQualityBudget().maxProjectiles)) return;

      // Avatars are drawn in screen space, but the relayed coordinates went through the
      // shooter's world mapping, which only agrees with ours on windows of the same shape.
      // So start the shot at the shooter's avatar as drawn here, and aim a player-targeted
      // shot at that avatar as drawn here. The relayed points are the fallback, and the
      // boss target, which lives in world space.
      const fromRelay = (px: number, py: number) =>
        viewport.worldToScreen((px / 100) * viewport.worldWidth, (py / 100) * viewport.worldHeight);
      const drawnCenter = (pos: { x: number; y: number }) =>
        avatarScreenCenter(pos, viewport.viewportWidth, viewport.viewportHeight, characterSize);

      const shooterPos = otherPlayersPositionsRef.current[playerId];
      const startScreen = shooterPos ? drawnCenter(shooterPos) : fromRelay(startX, startY);

      let targetScreen = fromRelay(targetX, targetY);
      if (targetPlayerId && targetPlayerId === currentPlayer?.id) {
        targetScreen = drawnCenter(playerPositionRef.current);
      } else if (targetPlayerId && otherPlayersPositionsRef.current[targetPlayerId]) {
        targetScreen = drawnCenter(otherPlayersPositionsRef.current[targetPlayerId]);
      }

      const newProjectile = {
        id: projectileId,
        startX: startScreen.x,
        startY: startScreen.y,
        targetX: targetScreen.x,
        targetY: targetScreen.y,
        emoji,
        targetPlayerId,
        progress: 0
      };
      
      setOtherPlayersProjectiles(prev => [...prev, newProjectile]);
    };
    /* eslint-enable @typescript-eslint/no-explicit-any */

    // Add listeners with specific handler references
    socket.on('boss_ring_attack', handleBossRingAttack);
    socket.on('players_pos', handlePlayersPos);
    socket.on('player_projectile_fired', handlePlayerProjectileFired);

    return () => {
      socket.off('boss_ring_attack', handleBossRingAttack);
      socket.off('players_pos', handlePlayersPos);
      socket.off('player_projectile_fired', handlePlayerProjectileFired);
    };
    // Socket listeners register per socket/viewport change; positions and currentLobby read latest via closure to avoid teardown thrash.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket, viewport, characterSize, currentPlayer?.id]);

  // Update parent component with current player position changes
  useEffect(() => {
    if (onPlayerPositionsUpdate && currentPlayer) {
      const currentPositions = {
        ...otherPlayersPositions,
        [currentPlayer.id]: { x: playerPosition.x + characterSize / 2, y: playerPosition.y + characterSize / 2 }
      };
      onPlayerPositionsUpdate(currentPositions);
    }
    // currentPlayer used only for .id (already in deps); onPlayerPositionsUpdate is provided by parent and may not be stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerPosition, otherPlayersPositions, onPlayerPositionsUpdate, currentPlayer?.id, characterSize]);

  // Throttled network updates - more responsive
  const lastNetworkUpdate = useRef({ x: 0, y: 0, time: 0 });
  const networkUpdateThrottle = 100; // 10 updates per second - balanced for performance

  const isMovingRef = useRef(false);
  const setMovingIfChanged = useCallback((moving: boolean) => {
    if (isMovingRef.current !== moving) {
      isMovingRef.current = moving;
      setIsMoving(moving);
    }
  }, []);

  useEffect(() => {
    // The 16 ms tick only runs while a movement key is held, so an idle
    // PlayerController does no work and never re-renders (perf trace F4).
    if (!MOVEMENT_KEYS.some(k => keys.has(k))) {
      setMovingIfChanged(false);
      // Send the resting position the last throttled tick may have skipped.
      const rest = playerPositionRef.current;
      const last = lastNetworkUpdate.current;
      if (Math.abs(rest.x - last.x) > 1 || Math.abs(rest.y - last.y) > 1) {
        const worldPos = viewport.screenToWorld(rest.x, rest.y);
        const { x: percentX, y: percentY } = worldToPercent(worldPos.x, worldPos.y, viewport.worldWidth, viewport.worldHeight);
        emit('player_pos', { x: percentX, y: percentY });
        lastNetworkUpdate.current = { x: rest.x, y: rest.y, time: Date.now() };
      }
      return;
    }

    const movePlayer = () => {
      setPlayerPosition(prev => {
        // newX/newY are assigned unconditionally below (lines ~424-425
        // after deltaX/deltaY normalization), so the prev.x/prev.y seed
        // values were dead. CodeQL js/useless-assignment-to-local.
        let moving = false;
        // MAINT-11: read from ref — keeps currentDirection out of the movement dep array
        let direction: SpriteDirection = currentDirectionRef.current;

        // Calculate movement vector for smooth diagonal movement
        let deltaX = 0;
        let deltaY = 0;

        // Horizontal movement
        if (keys.has('ArrowLeft') || keys.has('KeyA')) {
          deltaX -= moveSpeed;
          direction = 'left';
          moving = true;
        }
        if (keys.has('ArrowRight') || keys.has('KeyD')) {
          deltaX += moveSpeed;
          direction = 'right';
          moving = true;
        }
        
        // Vertical movement  
        if (keys.has('ArrowUp') || keys.has('KeyW')) {
          deltaY += moveSpeed; // Up moves toward bottom edge
          direction = 'up';
          moving = true;
        }
        if (keys.has('ArrowDown') || keys.has('KeyS')) {
          deltaY -= moveSpeed; // Down moves toward top edge
          direction = 'down';
          moving = true;
        }

        // Apply diagonal movement normalization for consistent speed
        if (deltaX !== 0 && deltaY !== 0) {
          // Normalize diagonal movement to prevent faster diagonal speed
          const normalizer = Math.sqrt(2) / 2;
          deltaX *= normalizer;
          deltaY *= normalizer;
        }

        // Apply movement with bounds checking (keep character in visible area)
        const newX = Math.max(0, Math.min(viewport.viewportWidth - characterSize, prev.x + deltaX));
        const newY = Math.max(50, Math.min(viewport.viewportHeight - characterSize - 50, prev.y + deltaY)); // Keep away from edges

        // Update movement state and direction
        setMovingIfChanged(moving);
        if (moving) {
          setCurrentDirection(direction);
        }

        // Throttled network updates - only send if enough time has passed and position changed
        const now = Date.now();
        const timeDelta = now - lastNetworkUpdate.current.time;
        const positionChanged = Math.abs(newX - lastNetworkUpdate.current.x) > 1 || 
                               Math.abs(newY - lastNetworkUpdate.current.y) > 1;

        if (positionChanged && timeDelta >= networkUpdateThrottle) {
          // Convert screen coordinates to world coordinates, then to percentage for server
          const worldPos = viewport.screenToWorld(newX, newY);
          const { x: percentX, y: percentY } = worldToPercent(worldPos.x, worldPos.y, viewport.worldWidth, viewport.worldHeight);
          
          emit('player_pos', { x: percentX, y: percentY });
          
          // Update throttle tracking
          lastNetworkUpdate.current = { x: newX, y: newY, time: now };
        }

        // Unchanged position (opposite keys, pinned against an edge): keep the same state
        // object so React skips the render.
        if (newX === prev.x && newY === prev.y) return prev;
        return { x: newX, y: newY };
      });
    };

    const interval = setInterval(movePlayer, 16); // ~60 FPS for immediate response
    return () => clearInterval(interval);
    // MAINT-11: currentDirection removed — promoted to currentDirectionRef so turning
    // no longer recreates the 16ms interval. keys/viewport/characterSize/moveSpeed/emit
    // are the only true deps of the effect closure.
  }, [keys, viewport, characterSize, moveSpeed, emit, setMovingIfChanged]);

  const handleShoot = useCallback((projectileData: Omit<Projectile, 'id' | 'progress'>) => {
    const newProjectile: Projectile = {
      ...projectileData,
      id: Math.random().toString(36).substring(2, 15),
      progress: 0
    };
    
    setProjectiles(prev => [...prev, newProjectile]);
  }, []);

  // Handle screen pointer down for shooting (replaces onClick to avoid mobile double-fire)
  const handleScreenPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    // Prevent synthetic mouse events on touch to avoid double-fire
    if (event.pointerType === 'touch') {
      event.preventDefault();
    }

    // Focus the element for keyboard input
    (event.currentTarget as HTMLElement).focus?.();

    event.stopPropagation();

    // Don't shoot if clicking on UI elements
    const target = event.target as HTMLElement;

    // Only ignore clicks on interactive UI elements marked with data-no-shoot
    if (target.closest('[data-no-shoot]')) {
      return;
    }

    // Allow clicks on player controller or its direct children (like character)
    const isValidTarget = target === event.currentTarget ||
                         event.currentTarget.contains(target);

    if (!isValidTarget) {
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const targetX = event.clientX - rect.left;
    const targetY = event.clientY - rect.top;
    
    // Start from the avatar as drawn (PlayerCharacter clamps the raw position)
    const { x: characterCenterX, y: characterCenterY } =
      avatarScreenCenter(playerPosition, viewport.viewportWidth, viewport.viewportHeight, characterSize);
    
    // Create projectile from character to click position
    const projectileData = {
      startX: characterCenterX,
      startY: characterCenterY,
      targetX,
      targetY,
      emoji: currentPlayer ? getProjectileEmoji(currentPlayer.avatar) : '⚡'
    };
    
    handleShoot(projectileData);
    
    // Convert screen coordinates to world coordinates, then to percentages before emitting
    // Site 4: worldToPercent now clamps to [0,100] — intentional canonicalization (MAINT-10)
    const startWorld = viewport.screenToWorld(characterCenterX, characterCenterY);
    const targetWorld = viewport.screenToWorld(targetX, targetY);
    const { x: percentStartX, y: percentStartY } = worldToPercent(startWorld.x, startWorld.y, viewport.worldWidth, viewport.worldHeight);
    const { x: percentTargetX, y: percentTargetY } = worldToPercent(targetWorld.x, targetWorld.y, viewport.worldWidth, viewport.worldHeight);

    // Emit projectile event for multiplayer visibility with percentage coordinates
    emit('player_projectile', {
      startX: percentStartX,
      startY: percentStartY,
      targetX: percentTargetX,
      targetY: percentTargetY,
      emoji: currentPlayer ? getProjectileEmoji(currentPlayer.avatar) : '⚡'
    });
    // emit and other viewport fields read via closure — including them would re-create the callback on every viewport tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerPosition, viewport.viewportWidth, viewport.viewportHeight, characterSize, handleShoot, currentPlayer]);

  const getProjectileEmoji = (avatarClass: AvatarClass): string => {
    const projectileEmojis: Record<AvatarClass, string> = {
      ranger: '🏹',
      rogue: '🔪', 
      bard: '🎵',
      sorcerer: '🔥',
      wizard: '⚡',
      warrior: '⚔️',
      paladin: '✨',
      cleric: '💫',
      oathbreaker: '🖤',
      monk: '👊'
    };
    
    return projectileEmojis[avatarClass];
  };

  // Where another player's avatar is drawn on this screen (top-left-origin pixels, the
  // frame projectiles use). UAT bug #9: lobby.playerPositions are world percentages and
  // were measured against playerPosition (screen pixels), so nothing was ever in range.
  // players_pos keeps otherPlayersPositions live in playerPosition's frame; the lobby
  // value (set at join, never updated) is only a fallback, converted the same way.
  const drawnCenterOf = useCallback((playerId: string): { x: number; y: number } | null => {
    let screenPos: { x: number; y: number } | undefined = otherPlayersPositionsRef.current[playerId];
    if (!screenPos) {
      const serverPos = currentLobby?.playerPositions?.[playerId];
      if (!serverPos) return null;
      const { x: worldX, y: worldY } = percentToWorld(
        Math.max(0, Math.min(100, serverPos.x)),
        Math.max(0, Math.min(100, serverPos.y)),
        viewport.worldWidth,
        viewport.worldHeight,
      );
      screenPos = viewport.worldToScreen(worldX, worldY);
    }
    return avatarScreenCenter(screenPos, viewport.viewportWidth, viewport.viewportHeight, characterSize);
  }, [currentLobby, viewport]);

  // Find nearest downed player for revive
  const findNearestDownedPlayer = useCallback(() => {
    if (!currentLobby || !currentPlayer) return null;

    const REVIVE_DISTANCE = 150; // On-screen pixels between the two drawn avatars
    const me = avatarScreenCenter(playerPosition, viewport.viewportWidth, viewport.viewportHeight, characterSize);

    let nearestPlayer: { id: string; distance: number } | null = null;
    for (const player of currentLobby.players) {
      if (player.id === currentPlayer.id) continue;
      if (!currentLobby.playerCombatStates?.[player.id]?.isDowned) continue;
      const them = drawnCenterOf(player.id);
      if (!them) continue;

      const distance = Math.hypot(them.x - me.x, them.y - me.y);
      if (distance <= REVIVE_DISTANCE && (!nearestPlayer || distance < nearestPlayer.distance)) {
        nearestPlayer = { id: player.id, distance };
      }
    }

    return nearestPlayer;
  }, [currentLobby, currentPlayer, playerPosition, viewport, drawnCenterOf]);

  // Special attack system with class-specific effects
  const handleSpecialAttack = useCallback((avatarClass: AvatarClass) => {
    // CLERIC: Heal entire party 50% HP
    if (avatarClass === 'cleric') {
      emit('heal_party');
      if (playHit) playHit();
      return;
    }
    
    // Bard and Paladin revive through revive_start. Non-healers skip it because the
    // server always refuses them (UAT 2026-12-10); their Q stays the special attack.
    if (AVATAR_CLASSES[avatarClass]?.role === 'healer') {
      const nearestDowned = findNearestDownedPlayer();
      if (nearestDowned) {
        emit('revive_start', { targetId: nearestDowned.id });
        if (playHit) playHit();
        return;
      }
    }
    
    // NO DOWNED PLAYERS NEARBY: Attack boss with special attack.
    // (effectText labels were here previously but never consumed —
    // emit('attack_boss') sends damage only. Re-add at the floating-
    // damage layer if class-flavored attack labels are wanted again.)
    let damage = 25;
    switch (avatarClass) {
      case 'ranger':      damage = 30; break;
      case 'rogue':       damage = 35; break;
      case 'bard':        damage = 20; break;
      case 'sorcerer':    damage = 40; break;
      case 'wizard':      damage = 38; break;
      case 'warrior':     damage = 32; break;
      case 'paladin':     damage = 28; break;
      case 'oathbreaker': damage = 42; break;
      case 'monk':        damage = 33; break;
    }
    
    emit('attack_boss', { damage });
    if (playHit) playHit();
  }, [emit, playHit, findNearestDownedPlayer]);

  // Removed createParticleExplosion function to prevent DOM manipulation errors

  // Nearest dev/qa player, as drawn on this screen. x/y are the target's drawn centre,
  // ready to use as a projectile target (was the raw world percentage, bug #9).
  const findNearestTargetPlayer = useCallback(() => {
    if (!currentLobby || !currentPlayer) return null;

    const me = avatarScreenCenter(playerPosition, viewport.viewportWidth, viewport.viewportHeight, characterSize);

    let nearestPlayer: { id: string; x: number; y: number } | null = null;
    let minDistance = Infinity;
    for (const player of currentLobby.players) {
      if (player.id === currentPlayer.id) continue;
      if (player.team !== 'developers' && player.team !== 'qa') continue;
      const them = drawnCenterOf(player.id);
      if (!them) continue;

      const distance = Math.hypot(them.x - me.x, them.y - me.y);
      if (distance < minDistance) {
        minDistance = distance;
        nearestPlayer = { id: player.id, x: them.x, y: them.y };
      }
    }

    return nearestPlayer;
  }, [currentLobby, currentPlayer, playerPosition, viewport, drawnCenterOf]);

  // MAINT-14: unified Ctrl-shoot helper for the keyboard and mobile Ctrl paths.
  // Creates the local projectile (its landing deals the boss damage, in
  // handleProjectileComplete) and relays it to the other players as player_projectile.
  // worldToPercent is already imported at L12 — do NOT re-implement the math (Pitfall 6).
  const handleShootAtTarget = useCallback((
    targetX: number,
    targetY: number,
    targetPlayerId: string | null
  ) => {
    if (!currentPlayer) return;

    // Start from the avatar as drawn (PlayerCharacter clamps the raw position).
    const start = avatarScreenCenter(playerPosition, viewport.viewportWidth, viewport.viewportHeight, characterSize);

    const newProjectile: Projectile = {
      id: Math.random().toString(36).substring(2, 15),
      startX: start.x,
      startY: start.y,
      targetX,
      targetY,
      emoji: getProjectileEmoji(currentPlayer.avatar),
      progress: 0
    };

    setProjectiles(prev => [...prev, newProjectile]);

    // Receivers draw the shot from this player's avatar on their own screen; the start
    // coordinates are a fallback for when they don't know where this player is yet.
    const startWorld = viewport.screenToWorld(start.x, start.y);
    const targetWorld = viewport.screenToWorld(targetX, targetY);
    const { x: psx, y: psy } = worldToPercent(startWorld.x, startWorld.y, viewport.worldWidth, viewport.worldHeight);
    const { x: ptx, y: pty } = worldToPercent(targetWorld.x, targetWorld.y, viewport.worldWidth, viewport.worldHeight);
    emit('player_projectile', {
      startX: psx,
      startY: psy,
      targetX: ptx,
      targetY: pty,
      emoji: getProjectileEmoji(currentPlayer.avatar),
      targetPlayerId: targetPlayerId || undefined
    });
  }, [playerPosition, characterSize, viewport, currentPlayer, emit]);

  // MAINT-14: unified cooldown ticker — replaces two identical inline blocks (Sites 1 & 2).
  // Sets specialAttackCooldown to 5000 and decrements by 100 every 100ms until 0.
  // setSpecialAttackCooldown is guaranteed stable by React (no dep needed).
  const cooldownIntervalRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const startCooldown = useCallback(() => {
    clearInterval(cooldownIntervalRef.current);
    let remaining = 5000;
    setSpecialAttackCooldown(remaining);
    cooldownIntervalRef.current = setInterval(() => {
      remaining -= 100;
      setSpecialAttackCooldown(remaining);
      if (remaining <= 0) clearInterval(cooldownIntervalRef.current);
    }, 100);
  }, []); // setSpecialAttackCooldown is stable (React guarantees setState identity)
  useEffect(() => () => clearInterval(cooldownIntervalRef.current), []);

  // Mobile touch input handlers — update the same keys Set as keyboard input
  const handleMobileKeyDown = useCallback((code: string) => {
    setKeys(prev => new Set(prev).add(code));

    // Handle jump (same logic as keyboard Space handler)
    if (code === 'Space' && !isJumping) {
      setIsJumping(true);
      emit('player_jump', { isJumping: true });
      scheduleLanding();
    }

    // Handle special attack (same logic as keyboard Q handler)
    // MAINT-14: startCooldown replaces inline 5000ms ticker (Site 2 of 2)
    if (code === 'KeyQ' && !qHeldRef.current && cooldownRef.current <= 0) {
      qHeldRef.current = true;
      if (currentPlayer && !isSpecialSilenced(currentPlayer.avatar)) {
        handleSpecialAttack(currentPlayer.avatar);
        startCooldown();
      }
    }

    // Handle shoot (same logic as keyboard Ctrl handler)
    // MAINT-14 Site 2: target resolution preserved; shoot body replaced by handleShootAtTarget
    if (code === 'ControlLeft' && currentPlayer && !ctrlHeldRef.current) {
      ctrlHeldRef.current = true;

      let targetX: number, targetY: number, targetPlayerId: string | null = null;

      if (currentPlayer.team === 'spectators') {
        const nearestPlayer = findNearestTargetPlayer();
        if (nearestPlayer) {
          targetX = nearestPlayer.x;
          targetY = nearestPlayer.y;
          targetPlayerId = nearestPlayer.id;
        } else {
          const centerWorld = viewport.worldToScreen(viewport.worldWidth * 0.5, viewport.worldHeight * 0.4);
          targetX = centerWorld.x;
          targetY = centerWorld.y;
        }
      } else {
        const bossWorld = viewport.worldToScreen(viewport.worldWidth * 0.5, viewport.worldHeight * 0.4);
        targetX = bossWorld.x;
        targetY = bossWorld.y;
      }

      handleShootAtTarget(targetX!, targetY!, targetPlayerId);
    }
  }, [isJumping, scheduleLanding, emit, currentPlayer,
      viewport, findNearestTargetPlayer, handleSpecialAttack,
      handleShootAtTarget, startCooldown]);

  const handleMobileKeyUp = useCallback((code: string) => {
    setKeys(prev => {
      const next = new Set(prev);
      next.delete(code);
      return next;
    });

    if (code === 'KeyQ') {
      qHeldRef.current = false;
    }
    if (code === 'ControlLeft') {
      ctrlHeldRef.current = false;
    }
  }, []);

  const handleOtherProjectileComplete = useCallback((projectile: Projectile) => {
    setOtherPlayersProjectiles(prev => prev.filter(p => p.id !== projectile.id));
  }, []);

  // Boss projectile collision handler
  const handleBossProjectileComplete = useCallback((projectile: Projectile) => {
    // Remove the boss projectile
    setBossProjectiles(prev => prev.filter(p => p.id !== projectile.id));
    
    if (!currentPlayer) return;
    
    // Use screen coordinates for both player and projectile (projectiles are already in screen coordinates)
    const playerPixelX = playerPosition.x + characterSize / 2;
    const playerPixelY = viewport.viewportHeight - (playerPosition.y + characterSize / 2); // Convert to top-based Y
    
    // Check collision with projectile target (both in pixel coordinates)
    const distance = Math.sqrt(
      Math.pow(playerPixelX - projectile.targetX, 2) + 
      Math.pow(playerPixelY - projectile.targetY, 2)
    );
    
    // If hit (within 300 pixels - much larger collision area for boss projectiles)
    if (distance < 300) {
      const damage = Math.floor(Math.random() * 3) + 2; // 2-4 damage
      
      // Play hit sound
      playHit();
      
      // Add attack animation
      addAttackAnimation({
        id: projectile.id,
        playerId: 'boss',
        damage,
        timestamp: Date.now(),
        x: projectile.targetX,
        y: projectile.targetY
      });
      
      // Emit boss damage to server
      emit('boss_damage_player', { playerId: currentPlayer.id, damage });
    }
  }, [currentPlayer, playerPosition, characterSize, viewport, playHit, addAttackAnimation, emit]);

  const handleProjectileComplete = useCallback((projectile: Projectile) => {
    // Remove the projectile from the list
    setProjectiles(prev => prev.filter(p => p.id !== projectile.id));
    
    if (!currentPlayer) return;
    
    if (currentPlayer.team === 'spectators' && projectile.targetPlayerId) {
      // Spectator attacking player
      const damage = Math.floor(Math.random() * 3) + 1; // 1-3 damage
      
      // Play hit sound
      playHit();
      
      // Add attack animation
      addAttackAnimation({
        id: projectile.id,
        playerId: currentPlayer.id,
        damage,
        timestamp: Date.now(),
        x: projectile.targetX,
        y: projectile.targetY
      });
      
      // Emit player attack to server
      emit('attack_player', { targetId: projectile.targetPlayerId, damage });
    } else {
      // Dev/QA attacking boss
      const bossAreaX = viewport.viewportWidth * 0.3; // Boss takes up center area
      const bossAreaY = viewport.viewportHeight * 0.2;
      const bossAreaWidth = viewport.viewportWidth * 0.4;
      const bossAreaHeight = viewport.viewportHeight * 0.6;
      
      const hitBoss = projectile.targetX >= bossAreaX && 
                     projectile.targetX <= bossAreaX + bossAreaWidth &&
                     projectile.targetY >= bossAreaY && 
                     projectile.targetY <= bossAreaY + bossAreaHeight;
      
      if (hitBoss && currentLobby?.gamePhase === 'battle') {
        // The server decides the damage (gameState.attackBoss ignores this value);
        // the number shown over the boss comes from combat:boss_damaged.
        const damage = Math.floor(Math.random() * 3) + 1;
        
        // Play hit sound
        playHit();
        
        // Emit attack to server
        emit('attack_boss', { damage });
      }
    }
  }, [viewport, currentPlayer, currentLobby, playHit, addAttackAnimation, emit]);

  // Reset player to visible position when entering battle
  useEffect(() => {
    if (currentLobby?.gamePhase === 'battle' && currentPlayer) {
      // Always reset to center-bottom when entering battle to ensure visibility
      const safeX = viewport.viewportWidth / 2 - characterSize / 2;
      const safeY = 150; // 150px from bottom of screen
      setPlayerPosition({ x: safeX, y: safeY });
    }
    // Position reset reads currentPlayer existence only — id change already triggers re-run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentLobby?.gamePhase, currentPlayer?.id, viewport.viewportWidth, viewport.viewportHeight, characterSize]);

  // Check if should be active (but always render container to prevent DOM reconciliation issues)
  const isActive = currentPlayer && currentLobby && currentLobby.gamePhase === 'battle';

  return (
    <>
    <div 
      className={`absolute inset-0 focus:outline-none ${isActive ? 'pointer-events-auto cursor-crosshair' : 'pointer-events-none'}`}
      onPointerDown={isActive ? handleScreenPointerDown : undefined}
      tabIndex={isActive ? 0 : -1}
      onKeyDown={isActive ? (e) => {
        const event = e.nativeEvent;
        if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
        setKeys(prev => new Set(prev).add(event.code));
        
        if (event.code === 'Space' && !isJumping) {
          e.preventDefault();
          setIsJumping(true);
          emit('player_jump', { isJumping: true });
          scheduleLanding();
        }
        
        // Handle emote key (E)
        if (event.code === 'KeyE') {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent('openEmoteModal'));
        }
        
        // Ctrl is not handled here: this keydown bubbles to the window listener, which
        // fires the shot. A second handler here used to fire a different kind of shot
        // (boss damage only, never relayed), so what others saw depended on focus.
      } : undefined}
      onKeyUp={isActive ? (e) => {
        const event = e.nativeEvent;
        if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
        setKeys(prev => {
          const newKeys = new Set(prev);
          newKeys.delete(event.code);
          return newKeys;
        });
      } : undefined}
      ref={isActive ? (el) => {
        // Only auto-focus during battle phase to prevent stealing focus from other UI elements
        if (el && document.activeElement !== el && currentLobby?.gamePhase === 'battle') {
          const activeElement = document.activeElement;
          // Don't steal focus if user is typing in an input field (like emote modal)
          if (activeElement instanceof HTMLInputElement || activeElement instanceof HTMLTextAreaElement) {
            return;
          }
          // Don't steal focus from open popovers/menus/dialogs (Radix UI), or any
          // element inside one. Stealing focus causes Radix to auto-close on focus loss.
          if (activeElement instanceof HTMLElement && activeElement.closest(
            '[data-radix-popper-content-wrapper],[role="dialog"],[role="menu"],[role="listbox"]'
          )) {
            return;
          }
          // Only auto-focus when no meaningful element holds focus (body or null).
          if (activeElement && activeElement !== document.body) {
            return;
          }
          el.focus();
        }
      } : undefined}
    >
      {isActive && currentPlayer && (
        <div style={{ 
          opacity: currentPlayer.team === 'spectators' ? 0.7 : 1,
          filter: currentPlayer.team === 'spectators' ? 'saturate(0.9)' : 'none'
        }}>
          <PlayerCharacter
            avatarClass={currentPlayer.avatar}
            playerName={currentPlayer.name}
            position={playerPosition}
            onPositionChange={setPlayerPosition}
            onShoot={handleShoot}
            isJumping={isJumping}
            jumpHeight={jumpHeight}
            isDead={false} // Could be tied to game state later
            isDowned={!!currentLobby?.playerCombatStates?.[currentPlayer.id]?.isDowned}
            containerWidth={viewport.viewportWidth}
            containerHeight={viewport.viewportHeight}
            playerId={currentPlayer.id}
            isMoving={isMoving}
            direction={currentDirection}
          />
        </div>
      )}

      {isActive && currentPlayer && currentLobby?.playerCombatStates?.[currentPlayer.id]?.isDowned && (
        <DownedOverlay reviveEndsAt={currentLobby.playerCombatStates[currentPlayer.id].reviveEndsAt} />
      )}

      {/* Other players */}
      {currentLobby && Object.entries(otherPlayersPositions).map(([playerId, position]) => {
        const player = currentLobby.players.find(p => p.id === playerId);
        if (!player) return null;
        
        return (
          <div key={playerId} style={{ 
            opacity: 0.9,
            filter: 'brightness(0.9)'
          }}>
            <PlayerCharacter
              avatarClass={player.avatar}
              playerName={player.name}
              position={position}
              onPositionChange={NOOP} // Other players can't be moved
              onShoot={NOOP} // Other players don't shoot from here
              isJumping={false} // TODO: sync jumping state
              isDead={false}
              isDowned={!!currentLobby.playerCombatStates?.[playerId]?.isDowned}
              containerWidth={viewport.viewportWidth}
              containerHeight={viewport.viewportHeight}
              playerId={playerId}
              isMoving={false} // TODO: sync movement state
              direction="down" // TODO: sync direction
            />
          </div>
        );
      })}
      
      <ProjectileSystem
        kind="own"
        projectiles={projectiles}
        onProjectileComplete={handleProjectileComplete}
      />
      
      {/* Boss Ring Attack Projectiles */}
      <ProjectileSystem
        kind="boss"
        projectiles={bossProjectiles}
        onProjectileComplete={handleBossProjectileComplete}
      />

      {/* Other players' projectiles */}
      <ProjectileSystem
        kind="other"
        projectiles={otherPlayersProjectiles}
        onProjectileComplete={handleOtherProjectileComplete}
      />
      
      {/* Bottom Left Controls - Positioned above PlayerHUD */}
      <div className="absolute bottom-24 left-6 z-50 flex flex-col gap-2" data-no-shoot>
        {/* Special Attack Cooldown Indicator */}
        {specialAttackCooldown > 0 && (
          <div className="bg-black bg-opacity-80 rounded-lg p-4 border-2 border-purple-500">
            <div className="text-white font-bold text-sm mb-2">SPECIAL ATTACK</div>
            <div className="w-24 h-3 bg-gray-700 rounded-full overflow-hidden">
              <div 
                className="h-full bg-gradient-to-r from-purple-500 to-blue-500 transition-all duration-100"
                style={{ width: `${((5000 - specialAttackCooldown) / 5000) * 100}%` }}
              />
            </div>
            <div className="text-purple-300 text-xs mt-1 text-center">
              {(specialAttackCooldown / 1000).toFixed(1)}s
            </div>
          </div>
        )}

        {/* Action Hints */}
        <div className="flex gap-2">
          {/* Q Key Hint */}
          {specialAttackCooldown === 0 && (
            <div className="bg-purple-900 bg-opacity-70 rounded-lg px-3 py-2 border border-purple-400">
              <div className="text-purple-200 font-bold text-sm flex items-center gap-2">
                <span className="bg-purple-600 px-2 py-1 rounded text-xs font-mono">Q</span>
                {healSilenced ? EFFECT_UI.silenced.caption(silenced.secondsLeft) : 'Special Attack Ready'}
              </div>
            </div>
          )}

        </div>
      </div>

      {/* Movement Instructions */}
      {/* Mobile virtual controls */}
      {isMobile && (
        <MobileControls
          onKeyDown={handleMobileKeyDown}
          onKeyUp={handleMobileKeyUp}
          isActive={!!isActive}
          disabledCodes={healSilenced ? ['KeyQ'] : undefined}
        />
      )}
    </div>

      {/* Controls and debug window, toggled with Tab. Outside the game area above: React
          events bubble through portals, and a tap in this window must never shoot. */}
      <Dialog open={showDebugModal} onOpenChange={setShowDebugModal}>
        <DialogContent size="lg" data-controls-window>
          <DialogHeader>
            <DialogTitle>🎮 Debug Info & Controls</DialogTitle>
            <DialogDescription>Press Tab to close</DialogDescription>
          </DialogHeader>
          <DialogBody
            tabIndex={0}
            role="region"
            aria-label="Controls and debug info"
            className="grid content-start items-start gap-4 focus-visible:outline-none sm:grid-cols-2"
          >
            <SettingsSection title="🎮 Controls">
              <dl className="space-y-2 text-xs leading-relaxed">
                <div>
                  <dt className="inline text-yellow-400">🏃 Arrow Keys / WASD:</dt> <dd className="inline">Move</dd>
                </div>
                <div>
                  <dt className="inline text-yellow-400">🤸 Spacebar:</dt> <dd className="inline">Jump</dd>
                </div>
                <div>
                  <dt className="inline text-yellow-400">🎯 Click anywhere:</dt> <dd className="inline">Shoot</dd>
                </div>
                <div>
                  <dt className="inline text-yellow-400">⌨️ Ctrl (L/R):</dt> <dd className="inline">Shoot at boss</dd>
                </div>
                <div>
                  <dt className="inline text-yellow-400">🌟 Q:</dt> <dd className="inline">Special attack (5s cooldown)</dd>
                </div>
                <div>
                  <dt className="inline text-yellow-400">💬 E:</dt> <dd className="inline">Emote</dd>
                </div>
                <div>
                  <dt className="inline text-yellow-400">🔧 Tab:</dt> <dd className="inline">Toggle this modal</dd>
                </div>
              </dl>
            </SettingsSection>

            <SettingsSection title="🔧 Debug Info">
              <div className="space-y-2 break-words text-xs leading-relaxed text-gray-300">
                <div>🎮 Player: {currentPlayer?.name || 'None'}</div>
                <div>📍 Position: ({playerPosition.x}, {playerPosition.y})</div>
                <div>🚀 Projectiles: {projectiles.length}</div>
                <div>💀 Boss Projectiles: {bossProjectiles.length}</div>
                <div>👥 Other Players: {Object.keys(otherPlayersPositions).length}</div>
                <div>⚡ Other Projectiles: {otherPlayersProjectiles.length}</div>
                <div>🎯 Viewport: {viewport.viewportWidth}x{viewport.viewportHeight}</div>
                <div>🌍 World: {viewport.worldWidth}x{viewport.worldHeight}</div>
                <div>📏 Scale: {viewport.scale.toFixed(3)}</div>
                <div>📹 Camera: ({viewport.cameraX.toFixed(1)}, {viewport.cameraY.toFixed(1)})</div>
              </div>
            </SettingsSection>
          </DialogBody>
        </DialogContent>
      </Dialog>
    </>
  );
});
