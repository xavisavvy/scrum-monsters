import { useEffect, useState } from 'react';

// Damage red — matches FloatingXP boss_damage palette for visual consistency
const DAMAGE_COLOR = '#E74C3C';
// Phase 45-04: heal green — matches the cleric/heal palette.
const HEAL_COLOR = '#2ECC71';
// Shield blue — absorbed damage shown over the shielded avatar.
const BLOCKED_COLOR = '#5DADE2';

export interface FloatingDamageProps {
  amount: number;
  startPosition: { x: number; y: number };
  onComplete: () => void;
  duration?: number;
  /**
   * Phase 45-04: 'damage' (default) renders red `-N`; 'heal' renders green `+N`;
   * 'blocked' renders a smaller blue `BLOCKED N` for shield-absorbed damage.
   */
  type?: 'damage' | 'heal' | 'blocked';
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

  const color = type === 'heal' ? HEAL_COLOR : type === 'blocked' ? BLOCKED_COLOR : DAMAGE_COLOR;
  const label = type === 'heal' ? `+${amount}` : type === 'blocked' ? `BLOCKED ${amount}` : `-${amount}`;

  return (
    <div
      className="floating-damage"
      style={{
        position: 'absolute',
        left: startPosition.x,
        top: startPosition.y,
        color,
        fontSize: type === 'blocked' ? '0.75rem' : '1.4rem',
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
