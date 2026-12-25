import { useEffect, useState } from 'react';
import { EFFECT_UI } from '@/lib/bossMechanicsUi';

// Damage red — matches FloatingXP boss_damage palette for visual consistency
const DAMAGE_COLOR = '#E74C3C';
// Phase 45-04: heal green — matches the cleric/heal palette.
const HEAL_COLOR = '#2ECC71';
// Shield blue — absorbed damage shown over the shielded avatar.
const BLOCKED_COLOR = '#5DADE2';
// Phase 54 D-11: crit gold/amber.
const CRIT_COLOR = '#F5B041';
// Phase 54 D-12: dodge white/silver.
const DODGE_COLOR = '#E5E8E8';

export type FloatingDamageType =
  | 'damage'
  | 'heal'
  | 'blocked'
  | 'crit'
  | 'dodge'
  | 'miss'
  | 'silenced'
  | 'drained';

const VARIANTS: Record<FloatingDamageType, { color: string; fontSize: string; label: (amount: number) => string }> = {
  damage: { color: DAMAGE_COLOR, fontSize: '1.4rem', label: (n) => `-${n}` },
  heal: { color: HEAL_COLOR, fontSize: '1.4rem', label: (n) => `+${n}` },
  blocked: { color: BLOCKED_COLOR, fontSize: '1rem', label: (n) => `BLOCKED ${n}` },
  crit: { color: CRIT_COLOR, fontSize: '1.8rem', label: (n) => `CRIT! ${n}` },
  dodge: { color: DODGE_COLOR, fontSize: '1rem', label: () => 'DODGE' },
  miss: { color: DODGE_COLOR, fontSize: '1rem', label: () => 'MISS' },
  silenced: { color: EFFECT_UI.silenced.color, fontSize: '1rem', label: () => `${EFFECT_UI.silenced.popup}` },
  drained: { color: EFFECT_UI.drained.color, fontSize: '1rem', label: () => `${EFFECT_UI.drained.popup}` },
};

export interface FloatingDamageProps {
  amount: number;
  startPosition: { x: number; y: number };
  onComplete: () => void;
  duration?: number;
  /**
   * Phase 45-04: 'damage' (default) renders red `-N`; 'heal' renders green `+N`;
   * 'blocked' renders a blue `BLOCKED N` for shield-absorbed damage.
   * Phase 54: 'crit' (D-11) renders a larger gold `CRIT! N`; 'dodge' (D-12)
   * renders a silver `DODGE` with no number.
   * Phase 59: 'miss', 'silenced' and 'drained' are words with no number.
   */
  type?: FloatingDamageType;
  /** Center the text horizontally on startPosition.x instead of starting there. */
  centered?: boolean;
}

export function FloatingDamage({
  amount,
  startPosition,
  onComplete,
  duration = 1000,
  type = 'damage',
  centered = false,
}: FloatingDamageProps) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setVisible(false);
      onComplete();
    }, duration);
    return () => clearTimeout(timer);
  }, [onComplete, duration]);

  if (!visible) return null;

  const variant = VARIANTS[type];
  const color = variant.color;
  const label = variant.label(amount);

  return (
    <div
      className="floating-damage"
      style={{
        position: 'absolute',
        left: startPosition.x,
        top: startPosition.y,
        color,
        fontSize: variant.fontSize,
        // `translate` composes with the floatUp keyframes' `transform`.
        translate: centered ? '-50% 0' : undefined,
        fontWeight: 'bold',
        fontFamily: '"Press Start 2P", monospace',
        textShadow: `0 0 6px ${color}80, 2px 2px 4px rgba(0,0,0,0.9)`,
        pointerEvents: 'none',
        zIndex: 60,
        animation: `floatUp ${duration}ms ease-out forwards`,
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </div>
  );
}
