import React, { useState, useEffect, useRef, useCallback, memo } from 'react';
import { AvatarClass, AVATAR_CLASSES } from '@/lib/gameTypes';
import { useGameState, type PendingDamageEvent } from '@/lib/stores/useGameState';
import { useShallow } from 'zustand/react/shallow';
import { SpriteRenderer } from './SpriteRenderer';
import { FloatingDamage } from './FloatingDamage';
import { BuffIconRow } from './BuffIconRow';
import { avatarScreenBox } from './avatarPlacement';
import { useQuality, QUALITY_BUDGETS } from '@/lib/settings/qualitySettings';
import { SpriteAnimation, SpriteDirection } from '@/hooks/useSpriteAnimation';

export interface PlayerPosition {
  x: number;
  y: number;
}

export interface Projectile {
  id: string;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  progress: number;
  emoji: string;
  targetPlayerId?: string;
}

interface PlayerCharacterProps {
  avatarClass: AvatarClass;
  playerName: string;
  position: PlayerPosition;
  onPositionChange: (position: PlayerPosition) => void;
  onShoot: (projectile: Omit<Projectile, 'id' | 'progress'>) => void;
  isJumping: boolean;
  jumpHeight?: number;
  isDead: boolean;
  containerWidth: number;
  containerHeight: number;
  playerId?: string;
  isMoving?: boolean;
  direction?: SpriteDirection;
  isDowned?: boolean;
}


const SHIELD_GLOW_COLOR = '#5DADE2';
const SHIELD_BLOCK_MS = 1000;
const NO_PENDING: PendingDamageEvent[] = [];

/** Keeps only the newest `max` events (events arrive oldest first). */
export function capDamageNumbers<T>(events: readonly T[], max: number): T[] {
  return events.length > max ? events.slice(events.length - max) : events.slice();
}

/** One damage or heal number over an avatar; clears its store entry when the float ends. */
function AvatarDamageNumber({ evt, x }: { evt: PendingDamageEvent; x: number }) {
  const clearPendingDamage = useGameState(s => s.clearPendingDamage);
  // Stable per event: FloatingDamage restarts its timer when onComplete changes.
  const handleDone = useCallback(() => clearPendingDamage(evt.id), [clearPendingDamage, evt.id]);
  return (
    <FloatingDamage
      amount={evt.amount}
      type={evt.type === 'heal' ? 'heal' : 'damage'}
      centered
      startPosition={{ x, y: -84 }}
      onComplete={handleDone}
    />
  );
}

export const PlayerCharacter = memo(function PlayerCharacter({
  avatarClass,
  playerName,
  position,
  onPositionChange: _onPositionChange,
  onShoot: _onShoot,
  isJumping,
  jumpHeight = 0,
  isDead,
  containerWidth,
  containerHeight,
  playerId,
  isMoving = false,
  direction = 'down',
  isDowned = false
}: PlayerCharacterProps) {
  const [isDamaged, setIsDamaged] = useState(false);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastProcessedAttackId = useRef<string | null>(null);
  
  // Scalar selectors — re-render ONLY when this player's HP/maxHp changes (MAINT-06)
  const currentHp = useGameState(s => s.currentLobby?.playerCombatStates?.[playerId ?? '']?.hp ?? 100);
  const maxHp = useGameState(s => s.currentLobby?.playerCombatStates?.[playerId ?? '']?.maxHp ?? 100);
  // Latest shield absorption on this player (combat:shield_absorbed); new id per hit.
  const shieldBlock = useGameState(s => (playerId ? s.shieldBlocks[playerId] : undefined));
  const [activeShieldBlock, setActiveShieldBlock] = useState<typeof shieldBlock>(undefined);
  // Seeded with the block present at mount so a remounted avatar doesn't replay it.
  const seenShieldBlockIdRef = useRef(shieldBlock?.id);
  useEffect(() => {
    if (shieldBlock && shieldBlock.id !== seenShieldBlockIdRef.current) {
      seenShieldBlockIdRef.current = shieldBlock.id;
      setActiveShieldBlock(shieldBlock);
    }
  }, [shieldBlock]);
  const isShieldGlowing = !!activeShieldBlock;
  // Stable per block: FloatingDamage restarts its timer when onComplete changes,
  // and this component re-renders on every movement tick.
  const activeShieldBlockId = activeShieldBlock?.id;
  const handleShieldBlockDone = useCallback(() => {
    setActiveShieldBlock(cur => (cur?.id === activeShieldBlockId ? undefined : cur));
  }, [activeShieldBlockId]);
  // Phase 54 D-12: dodge popup, same seeded-ref plumbing as the shield block.
  const dodge = useGameState(s => (playerId ? s.dodges[playerId] : undefined));
  const [activeDodge, setActiveDodge] = useState<typeof dodge>(undefined);
  const seenDodgeIdRef = useRef(dodge?.id);
  useEffect(() => {
    if (dodge && dodge.id !== seenDodgeIdRef.current) {
      seenDodgeIdRef.current = dodge.id;
      setActiveDodge(dodge);
    }
  }, [dodge]);
  const activeDodgeId = activeDodge?.id;
  const handleDodgeDone = useCallback(() => {
    setActiveDodge(cur => (cur?.id === activeDodgeId ? undefined : cur));
  }, [activeDodgeId]);
  // Phase 59: SILENCED / DRAINED popup. Seeded like the dodge popup: the store keeps the entry.
  const debuff = useGameState(s => (playerId ? s.debuffPopups[playerId] : undefined));
  const [activeDebuff, setActiveDebuff] = useState<typeof debuff>(undefined);
  const seenDebuffIdRef = useRef(debuff?.id);
  useEffect(() => {
    if (debuff && debuff.id !== seenDebuffIdRef.current) {
      seenDebuffIdRef.current = debuff.id;
      setActiveDebuff(debuff);
    }
  }, [debuff]);
  const activeDebuffId = activeDebuff?.id;
  const handleDebuffDone = useCallback(() => {
    setActiveDebuff(cur => (cur?.id === activeDebuffId ? undefined : cur));
  }, [activeDebuffId]);
  // useShallow for array identity — prevents re-render when unrelated lobby fields change
  const { attackAnimations } = useGameState(useShallow(s => ({ attackAnimations: s.attackAnimations })));
  // combat:player_damaged / combat:player_healed numbers for this player.
  const pendingDamage = useGameState(
    useShallow(s => (playerId ? s.pendingDamageEvents.filter(e => e.playerId === playerId) : NO_PENDING)),
  );

  const maxDamageNumbers = useQuality(s => QUALITY_BUDGETS[s.effectiveLevel].maxDamageNumbers);
  const visibleDamage = capDamageNumbers(pendingDamage, maxDamageNumbers);
  const clearPendingDamageEvt = useGameState(s => s.clearPendingDamage);
  // Numbers pushed out by the budget never render, so drop them from the store.
  useEffect(() => {
    const dropped = pendingDamage.length - visibleDamage.length;
    for (let i = 0; i < dropped; i++) clearPendingDamageEvt(pendingDamage[i].id);
  }, [pendingDamage, visibleDamage.length, clearPendingDamageEvt]);

  const character = AVATAR_CLASSES[avatarClass];
  const characterSize = 60; // Size of character sprite (24px * 2.5 scale)

  const healthPercentage = (currentHp / maxHp) * 100;

  // Determine sprite animation based on character state
  const getSpriteAnimation = (): SpriteAnimation => {
    if (isDead || isDowned) return 'death';
    if (isJumping) return 'victory'; // Use victory pose for jumping
    if (isMoving) return 'walk';
    return 'idle';
  };

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    };
  }, []);

  // Phase 42-01 (FIX-04): also flash on HP decrement (canonical damage signal).
  // The attackAnimations hook below stays — boss melee/AoE damage doesn't enqueue
  // attackAnimations, so previously the player took damage with no perceptual signal.
  const previousHpRef = useRef<number>(currentHp);
  useEffect(() => {
    if (currentHp < previousHpRef.current && playerId) {
      setIsDamaged(true);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => {
        setIsDamaged(false);
        timeoutRef.current = null;
      }, 400);
    }
    previousHpRef.current = currentHp;
  }, [currentHp, playerId]);

  // Watch for NEW attack animations targeting this player to trigger damage flash
  useEffect(() => {
    if (attackAnimations.length > 0 && playerId) {
      const latestAttack = attackAnimations[attackAnimations.length - 1];
      
      // Only trigger flash for attacks targeting this player that are new
      if (latestAttack.id !== lastProcessedAttackId.current) {
        // Check if this attack is targeting this player (boss attacks or spectator attacks)
        // Your own hits and misses on the boss are not attacks on you.
        const isTargetedAtThisPlayer = latestAttack.kind !== 'boss_hit' &&
                                     latestAttack.kind !== 'boss_miss' &&
                                     (latestAttack.playerId === 'boss' || // Boss attacks affect everyone
                                      latestAttack.playerId === playerId); // Direct player attacks
        
        if (isTargetedAtThisPlayer) {
          lastProcessedAttackId.current = latestAttack.id;
          setIsDamaged(true);
          
          // Clear any existing timeout
          if (timeoutRef.current) {
            clearTimeout(timeoutRef.current);
          }
          
          // Set new timeout for damage flash
          timeoutRef.current = setTimeout(() => {
            setIsDamaged(false);
            timeoutRef.current = null;
          }, 400); // Flash for 400ms
        }
      }
    }
  }, [attackAnimations, playerId]);

  // Current sprite animation
  const spriteAnimation = getSpriteAnimation();

  const handleClick = (_event: React.MouseEvent<HTMLDivElement>) => {
    if (isDead) return;
    
    // Don't handle clicks on the character itself - let them bubble up to parent
    // This allows clicking anywhere else on the screen to shoot projectiles
  };

  // Clamp position to stay within viewport bounds (shared with projectile anchoring)
  const box = avatarScreenBox(position, containerWidth, containerHeight, characterSize, jumpHeight);

  return (
    <div
      className="absolute pointer-events-auto cursor-crosshair"
      data-damaged={isDamaged ? 'true' : 'false'}
      data-downed={isDowned ? 'true' : undefined}
      data-shield-blocked={isShieldGlowing ? 'true' : undefined}
      style={{
        filter: isDowned ? 'grayscale(1)' : undefined,
        left: box.left,
        top: box.top,
        width: characterSize,
        height: characterSize,
        zIndex: 75
      }}
      onClick={handleClick}
    >
      {/* Character Sprite */}
      <SpriteRenderer
        avatarClass={avatarClass}
        animation={spriteAnimation}
        direction={direction}
        isMoving={isMoving}
        size={2.5}
        className="w-full h-full"
        style={{
          filter: isDamaged 
            ? `brightness(2.5) contrast(2) saturate(1.5) hue-rotate(15deg) drop-shadow(2px 2px 4px ${character.color})`
            : isShieldGlowing
              ? `brightness(1.3) drop-shadow(0 0 6px ${SHIELD_GLOW_COLOR}) drop-shadow(0 0 12px ${SHIELD_GLOW_COLOR})`
              : `drop-shadow(2px 2px 4px ${character.color})`,
          transform: isDamaged ? 'scale(1.1)' : 'scale(1)',
          transition: 'transform 0.1s ease, filter 0.1s ease'
        }}
      />
      
      {/* Shield absorption: "BLOCKED N" floats up from above the name label */}
      {activeShieldBlock && (
        <FloatingDamage
          key={activeShieldBlock.id}
          amount={activeShieldBlock.amount}
          type="blocked"
          centered
          startPosition={{ x: characterSize / 2, y: -56 }}
          duration={SHIELD_BLOCK_MS}
          onComplete={handleShieldBlockDone}
        />
      )}

      {/* Damage and heal numbers for this player, floating up over the avatar */}
      {visibleDamage.map(evt => (
        <AvatarDamageNumber key={evt.id} evt={evt} x={characterSize / 2} />
      ))}

      {/* Phase 54 D-12: "DODGE" popup (no number) */}
      {activeDodge && (
        <FloatingDamage
          key={activeDodge.id}
          amount={0}
          type="dodge"
          centered
          startPosition={{ x: characterSize / 2, y: -56 }}
          duration={SHIELD_BLOCK_MS}
          onComplete={handleDodgeDone}
        />
      )}

      {/* Phase 59: "SILENCED" / "DRAINED" popup (no number) */}
      {activeDebuff && (
        <FloatingDamage
          key={activeDebuff.id}
          amount={0}
          type={activeDebuff.type}
          centered
          startPosition={{ x: characterSize / 2, y: -56 }}
          duration={SHIELD_BLOCK_MS}
          onComplete={handleDebuffDone}
        />
      )}

      {/* Phase 54 D-14: active effect icons under the avatar */}
      {playerId && (
        <div
          className="absolute left-1/2 -translate-x-1/2 pointer-events-none"
          style={{ top: characterSize + 4 }}
        >
          <BuffIconRow targetKey={playerId} />
        </div>
      )}

      {isDowned && (
        <div
          data-testid="downed-marker"
          role="img"
          aria-label={`${playerName} is down`}
          className="absolute -top-14 left-1/2 transform -translate-x-1/2 text-xs font-bold text-white bg-red-600 px-2 py-0.5 rounded-full whitespace-nowrap"
          style={{ filter: 'none' }}
        >
          {'\u{1F480}'} DOWN
        </div>
      )}

      {/* Character Name Label */}
      <div 
        className="absolute -top-8 left-1/2 transform -translate-x-1/2 text-xs font-bold text-white bg-black bg-opacity-70 px-2 py-1 rounded whitespace-nowrap"
        style={{ color: character.color }}
      >
        {playerName}
      </div>
      
      {/* Health Bar */}
      <div className="absolute -top-4 left-1/2 transform -translate-x-1/2 w-12 h-1 bg-gray-600 rounded overflow-hidden">
        <div 
          className={`h-full transition-all duration-300 ${
            healthPercentage > 60 ? 'bg-green-500' : 
            healthPercentage > 30 ? 'bg-yellow-500' : 'bg-red-500'
          }`}
          style={{ width: isDead ? '0%' : `${Math.max(0, healthPercentage)}%` }}
        />
      </div>
    </div>
  );
});