import { useCallback, useEffect, useRef, useState } from 'react';
import type { AvatarClass } from '@/lib/gameTypes';
import { AVATAR_CLASSES } from '@shared/gameEvents';
import { isOwnEffectLive } from '@/lib/hooks/useOwnEffect';

const COOLDOWN_MS = 5000;
const TICK_MS = 100;

/** Q is the Cleric's heal, the one special that silence blocks (Phase 59 D-08). */
export function isSpecialSilenced(avatar: AvatarClass): boolean {
  return avatar === 'cleric' && isOwnEffectLive('silenced');
}

interface SpecialAttackOptions {
  avatar: AvatarClass | undefined;
  emit: (event: 'heal_party' | 'revive_start' | 'attack_boss', data?: unknown) => void;
  playHit?: () => void;
  /** Who a Bard or Paladin would revive. Leave it out to always attack. */
  findReviveTarget?: () => { id: string } | null;
}

/** The special attack and its 5 second cooldown, shared by the desktop and phone battle screens. */
export function useSpecialAttack({ avatar, emit, playHit, findReviveTarget }: SpecialAttackOptions) {
  const [cooldownMs, setCooldownMs] = useState(0);
  // Written as the cooldown runs, so two calls of use() before a render fire once.
  const remainingRef = useRef(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  const startCooldown = useCallback(() => {
    clearInterval(intervalRef.current);
    remainingRef.current = COOLDOWN_MS;
    setCooldownMs(COOLDOWN_MS);
    intervalRef.current = setInterval(() => {
      remainingRef.current -= TICK_MS;
      setCooldownMs(remainingRef.current);
      if (remainingRef.current <= 0) clearInterval(intervalRef.current);
    }, TICK_MS);
  }, []);
  useEffect(() => () => clearInterval(intervalRef.current), []);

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
      const nearestDowned = findReviveTarget?.();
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
  }, [emit, playHit, findReviveTarget]);

  const use = useCallback(() => {
    if (!avatar || remainingRef.current > 0 || isSpecialSilenced(avatar)) return;
    handleSpecialAttack(avatar);
    startCooldown();
  }, [avatar, handleSpecialAttack, startCooldown]);

  return { cooldownMs, use, handleSpecialAttack, startCooldown };
}
