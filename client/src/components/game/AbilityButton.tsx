import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { AbilityDefinition } from '@shared/abilityTypes';
import { MasteryTier } from '@shared/classMasteryTypes';
import { useAbilities, formatCooldown } from '@/lib/stores/useAbilities';
import { EFFECT_UI } from '@/lib/bossMechanicsUi';

interface AbilityButtonProps {
  ability: AbilityDefinition;
  isUnlocked: boolean;
  requiredTier: MasteryTier;
  onActivate: (abilityId: string) => void;
  disabled?: boolean;
  /** Whole seconds of silence left on the player (Phase 59 D-08). */
  silencedSeconds?: number;
}

export function AbilityButton({
  ability,
  isUnlocked,
  requiredTier,
  onActivate,
  disabled = false,
  silencedSeconds = 0,
}: AbilityButtonProps) {
  const { isOnCooldown, getCooldownProgress, getRemainingMs } = useAbilities();
  const prefersReducedMotion = useReducedMotion();

  const [justActivated, setJustActivated] = useState(false);
  const [progress, setProgress] = useState(0);
  const [remainingMs, setRemainingMs] = useState(0);
  const animationFrameRef = useRef<number | null>(null);
  const isCooling = isOnCooldown(ability.id);

  // Ref-based animation loop for smooth cooldown visuals
  useEffect(() => {
    if (!isCooling) {
      setProgress(100);
      setRemainingMs(0);
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      return;
    }

    const animate = () => {
      // Read directly from store to avoid re-renders
      const currentProgress = getCooldownProgress(ability.id);
      const currentRemaining = getRemainingMs(ability.id);

      setProgress(currentProgress);
      setRemainingMs(currentRemaining);

      // Continue animation if still on cooldown
      if (currentProgress < 100) {
        animationFrameRef.current = requestAnimationFrame(animate);
      }
    };

    animationFrameRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isCooling, ability.id, getCooldownProgress, getRemainingMs]);

  // Determine border color based on role (effectType of ability)
  const getBorderColor = () => {
    switch (ability.effectType) {
      case 'taunt':
      case 'shield':
        return 'border-amber-500/80'; // Tank classes
      case 'heal':
        return 'border-green-500/80'; // Healer classes
      case 'damage':
      case 'buff':
      case 'debuff':
      default:
        return 'border-blue-500/80'; // DPS classes
    }
  };

  // State order: tier lock, then silence, then cooldown.
  const isSilenced = isUnlocked && silencedSeconds > 0;
  const silencedName = isSilenced ? `${ability.name}. Silenced, ${silencedSeconds}s left` : undefined;

  const handleClick = () => {
    if (!isUnlocked || isSilenced || isCooling || disabled) return;
    onActivate(ability.id);
    setJustActivated(true);
    setTimeout(() => setJustActivated(false), 300);
  };

  const isDisabled = !isUnlocked || isSilenced || isCooling || disabled;
  const borderColor = getBorderColor();
  // A silenced button stays at full opacity so its countdown reads; the overlay dims it.
  const stateClass = isSilenced
    ? 'cursor-not-allowed'
    : isDisabled
      ? 'opacity-50 cursor-not-allowed'
      : 'hover:scale-105 active:scale-95 cursor-pointer';

  return (
    <button
      className={`
        relative w-16 h-16 rounded-lg bg-black/80 border-2 transition-transform duration-100
        ${borderColor}
        ${stateClass}
      `}
      onClick={handleClick}
      disabled={isDisabled}
      title={silencedName ?? `${ability.name}: ${ability.description}`}
      aria-label={silencedName}
    >
      {/* Ability name and icon area */}
      <div className="ability-content p-1 flex items-center justify-center h-full">
        <span className="text-xs font-bold text-white truncate">{ability.name}</span>
      </div>

      {/* Cooldown overlay - CSS conic-gradient */}
      {isCooling && !isSilenced && (
        <div
          className="absolute inset-0 rounded-lg pointer-events-none"
          style={{
            background: `conic-gradient(rgba(0, 0, 0, 0.7) ${100 - progress}%, transparent ${100 - progress}%)`,
          }}
        />
      )}

      {/* Cooldown timer text */}
      {isCooling && !isSilenced && remainingMs > 0 && (
        <div className="absolute inset-0 flex items-center justify-center">
          {/* text-sm for "9.6s": at text-lg the 4-glyph pixel-font label overflows the button. */}
          <span
            className={`${remainingMs < 10000 ? 'text-sm' : 'text-lg'} font-bold text-white drop-shadow-[0_0_4px_rgba(0,0,0,1)]`}
          >
            {formatCooldown(remainingMs)}
          </span>
        </div>
      )}

      {isSilenced && (
        <div className="absolute inset-0 rounded-lg bg-black/60 flex flex-col items-center justify-center">
          <span className="text-lg leading-none">{EFFECT_UI.silenced.glyph}</span>
          <span className="text-xs font-bold text-white">{silencedSeconds}</span>
        </div>
      )}

      {/* Lock overlay for tier-locked abilities */}
      {!isUnlocked && (
        <div className="absolute inset-0 rounded-lg bg-black/60 flex flex-col items-center justify-center">
          <span className="text-lg">&#x1F512;</span>
          <span className="text-[10px] text-gray-400">{requiredTier}</span>
        </div>
      )}

      {/* Activation flash overlay */}
      {justActivated && !prefersReducedMotion && (
        <motion.div
          className="absolute inset-0 rounded-lg bg-white/40 pointer-events-none"
          initial={{ opacity: 1 }}
          animate={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
        />
      )}
    </button>
  );
}
