import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Lock } from 'lucide-react';
import { AbilityDefinition } from '@shared/abilityTypes';
import { MasteryTier } from '@shared/classMasteryTypes';
import { useAbilities, formatCooldown } from '@/lib/stores/useAbilities';
import { EFFECT_UI } from '@/lib/bossMechanicsUi';
import { ABILITY_ICONS, type AbilityId } from './phone/abilityIcons';
import { useHold } from './phone/useHold';

interface AbilityButtonProps {
  ability: AbilityDefinition;
  isUnlocked: boolean;
  requiredTier: MasteryTier;
  onActivate: (abilityId: string) => void;
  disabled?: boolean;
  /** Whole seconds of silence left on the player (Phase 59 D-08). */
  silencedSeconds?: number;
  /** 'square' is the desktop button, 'round' the 48px icon button of phones. */
  variant?: 'square' | 'round';
  /** A press, also one that does nothing (locked, silenced, cooling). */
  onPress?: () => void;
  /** Round only: a press and hold, true when it starts and false on release. */
  onHold?: (held: boolean) => void;
}

/** Border color by what the ability does. */
export function abilityBorderColor(effectType: AbilityDefinition['effectType']): string {
  switch (effectType) {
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
}

function CooldownSweep({ progress, shape }: { progress: number; shape: string }) {
  return (
    <div
      className={`absolute inset-0 ${shape} pointer-events-none`}
      style={{
        background: `conic-gradient(rgba(0, 0, 0, 0.7) ${100 - progress}%, transparent ${100 - progress}%)`,
      }}
    />
  );
}

interface RoundButtonProps {
  /** The accessible name. */
  label: string;
  /** What the circle shows: an icon, or an item's emoji and count. */
  children: React.ReactNode;
  borderColor: string;
  disabled: boolean;
  onClick: () => void;
  silencedSeconds?: number;
  cooldown?: { progress: number; remainingMs: number } | null;
  locked?: boolean;
  onHold?: (held: boolean) => void;
  /** Faded like a disabled button, but still works. */
  dimmed?: boolean;
  className?: string;
  'aria-haspopup'?: 'dialog';
}

/**
 * The round button of the phone battle, with today's state overlays. It is
 * aria-disabled, not disabled, so a press on it still names it in the caption.
 * The caller's onClick must do nothing while `disabled`.
 */
export function RoundButton({
  label,
  children,
  borderColor,
  disabled,
  onClick,
  silencedSeconds = 0,
  cooldown = null,
  locked = false,
  onHold,
  dimmed = false,
  className = '',
  'aria-haspopup': hasPopup,
}: RoundButtonProps) {
  const press = useHold(onHold, onClick);
  const silenced = silencedSeconds > 0;
  // A countdown takes the icon's place: on 48px they can't both be read.
  const counting = silenced || (cooldown?.remainingMs ?? 0) > 0;
  return (
    <button
      type="button"
      data-testid="action-button"
      className={`pa-button phone-focus phone-tap relative flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-full border-2 bg-black/80 p-0 text-white ${borderColor} ${(disabled && !silenced) || dimmed ? 'opacity-50' : ''} ${className}`}
      {...press}
      aria-disabled={disabled || undefined}
      aria-label={label}
      aria-haspopup={hasPopup}
    >
      {!counting && children}
      {cooldown && !silenced && (
        <>
          <CooldownSweep progress={cooldown.progress} shape="rounded-full" />
          {cooldown.remainingMs > 0 && (
            <span className="absolute inset-0 flex items-center justify-center text-base font-bold drop-shadow-[0_0_4px_rgba(0,0,0,1)]">
              {Math.ceil(cooldown.remainingMs / 1000)}
            </span>
          )}
        </>
      )}
      {silenced && (
        <span className="absolute inset-0 flex flex-col items-center justify-center rounded-full bg-black/60">
          <span className="text-xs leading-4" aria-hidden="true">{EFFECT_UI.silenced.glyph}</span>
          <span className="text-xs font-bold leading-4">{silencedSeconds}</span>
        </span>
      )}
      {locked && (
        <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/60">
          <Lock className="h-5 w-5" aria-hidden="true" />
        </span>
      )}
    </button>
  );
}

export function AbilityButton({
  ability,
  isUnlocked,
  requiredTier,
  onActivate,
  disabled = false,
  silencedSeconds = 0,
  variant = 'square',
  onPress,
  onHold,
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

  // State order: tier lock, then silence, then cooldown.
  const isSilenced = isUnlocked && silencedSeconds > 0;
  const silencedName = isSilenced ? `${ability.name}. Silenced, ${silencedSeconds}s left` : undefined;

  const handleClick = () => {
    onPress?.();
    if (!isUnlocked || isSilenced || isCooling || disabled) return;
    onActivate(ability.id);
    setJustActivated(true);
    setTimeout(() => setJustActivated(false), 300);
  };

  const isDisabled = !isUnlocked || isSilenced || isCooling || disabled;
  const borderColor = abilityBorderColor(ability.effectType);
  if (variant === 'round') {
    const Icon = ABILITY_ICONS[ability.id as AbilityId];
    const lockedName = isUnlocked ? undefined : `${ability.name}. Locked until ${requiredTier}`;
    return (
      <RoundButton
        label={silencedName ?? lockedName ?? ability.name}
        borderColor={borderColor}
        disabled={isDisabled}
        onClick={handleClick}
        onHold={onHold}
        silencedSeconds={isSilenced ? silencedSeconds : 0}
        cooldown={isCooling ? { progress, remainingMs } : null}
        locked={!isUnlocked}
      >
        <Icon className="h-6 w-6" aria-hidden="true" />
      </RoundButton>
    );
  }

  // A silenced button stays at full opacity so its countdown reads; the overlay dims it.
  const stateClass = isSilenced
    ? 'cursor-not-allowed'
    : isDisabled
      ? 'opacity-50 cursor-not-allowed'
      : 'hover:scale-105 active:scale-95 cursor-pointer';

  // The name stays readable above every state, which then takes the line under it.
  const showsCooldown = isCooling && !isSilenced && remainingMs > 0;
  const hasState = isSilenced || showsCooldown || !isUnlocked;

  return (
    <button
      className={`
        relative w-[84px] h-16 [@media(max-height:500px)]:w-16 rounded-lg bg-black/80 border-2 transition-transform duration-100
        ${borderColor}
        ${stateClass}
      `}
      onClick={handleClick}
      disabled={isDisabled}
      title={silencedName ?? `${ability.name}: ${ability.description}`}
      aria-label={silencedName}
    >
      {/* Cooldown overlay - CSS conic-gradient */}
      {isCooling && !isSilenced && <CooldownSweep progress={progress} shape="rounded-lg" />}

      {/* Cooldown timer text */}
      {showsCooldown && (
        <div className="absolute inset-x-0 bottom-1 flex justify-center">
          {/* text-sm: the 4-glyph "9.6s" in the pixel font must fit under the name. */}
          <span
            className={`text-sm leading-5 font-bold text-white drop-shadow-[0_0_4px_rgba(0,0,0,1)]`}
          >
            {formatCooldown(remainingMs)}
          </span>
        </div>
      )}

      {isSilenced && (
        <div className="absolute inset-0 rounded-lg bg-black/60 flex items-end justify-center gap-1 pb-1">
          <span className="text-base leading-5">{EFFECT_UI.silenced.glyph}</span>
          <span className="text-sm leading-5 font-bold text-white">{silencedSeconds}</span>
        </div>
      )}

      {/* Lock overlay for tier-locked abilities */}
      {!isUnlocked && (
        <div className="absolute inset-0 rounded-lg bg-black/60 flex flex-col items-center justify-end">
          <span className="text-xs leading-4">&#x1F512;</span>
          <span className="text-[10px] leading-3 text-gray-400">{requiredTier}</span>
        </div>
      )}

      {/* The full name, over the overlays. A plain font: the pixel font is twice as wide,
          and "Resurrection" would not fit on a line. */}
      <div
        className={`ability-content absolute inset-0 flex justify-center pointer-events-none ${hasState ? 'items-start pt-0.5' : 'items-center'}`}
      >
        <span
          data-testid="ability-name"
          className="text-center text-xs leading-[14px] font-bold text-white [overflow-wrap:anywhere] [@media(max-height:500px)]:text-[10px] [@media(max-height:500px)]:tracking-tight"
          style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
        >
          {ability.name}
        </span>
      </div>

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
