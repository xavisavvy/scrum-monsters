import { useCallback, useEffect, useRef, useState } from 'react';
import { useGameState } from '@/lib/stores/useGameState';
import { useAudio } from '@/lib/stores/useAudio';
import type { Boss } from '@/lib/gameTypes';

const MAX_MISS_POPUPS = 3;
/** Flash after a server-confirmed hit, a little longer for projectile hits. */
const HIT_FLASH_MS = 300;
const CLICK_FLASH_MS = 500;
const DEATH_ANIMATION_MS = 3000;
/** Layered explosions of the death animation. */
const DEATH_EXPLOSION_DELAYS_MS = [0, 200, 400, 800];

/**
 * Everything the boss does besides standing there: hit flash, explosion and death
 * sounds, music fade, and the crit, hit and miss popups. Drawing them is up to the caller.
 *
 * Only one user of this hook may be mounted at a time, or sounds play twice.
 */
export function useBossEffects(boss: Boss) {
  const [isDamaged, setIsDamaged] = useState(false);
  const [isDeathAnimationActive, setIsDeathAnimationActive] = useState(false);
  const [deathAnimationStarted, setDeathAnimationStarted] = useState(false);
  const attackAnimations = useGameState(s => s.attackAnimations);
  const { playExplosion, fadeOutBossMusicSlowly } = useAudio();
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastProcessedAttackId = useRef<string | null>(null);
  const deathAnimationRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const explosionRefs = useRef<ReturnType<typeof setTimeout>[]>([]);

  // Phase 54 D-11: gold CRIT! popup over the boss; seeded so remounts don't replay.
  const bossCrit = useGameState(s => s.bossCrit);
  const [activeCrit, setActiveCrit] = useState<typeof bossCrit>(null);
  const seenCritIdRef = useRef(bossCrit?.id);
  useEffect(() => {
    if (bossCrit && bossCrit.id !== seenCritIdRef.current) {
      seenCritIdRef.current = bossCrit.id;
      setActiveCrit(bossCrit);
    }
  }, [bossCrit]);
  const activeCritId = activeCrit?.id;
  const clearCrit = useCallback(() => {
    setActiveCrit(cur => (cur?.id === activeCritId ? null : cur));
  }, [activeCritId]);
  // Your own hits on the boss, with the damage the server applied (crits use the popup above).
  const bossHits = attackAnimations.filter(a => a.kind === 'boss_hit');
  const hitNumbers = bossHits.filter(a => !a.isCrit);
  // Your own attacks that missed a phased-out boss.
  const misses = attackAnimations.filter(a => a.kind === 'boss_miss').slice(-MAX_MISS_POPUPS);

  // Cleanup timeouts on unmount
  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      if (deathAnimationRef.current) {
        clearTimeout(deathAnimationRef.current);
        deathAnimationRef.current = null;
      }
      explosionRefs.current.forEach(clearTimeout);
      explosionRefs.current = [];
    };
  }, []);

  // Handle boss death animation trigger
  useEffect(() => {
    if (boss.defeated && !deathAnimationStarted) {
      setDeathAnimationStarted(true);
      setIsDeathAnimationActive(true);

      // Play multiple layered explosion sounds
      explosionRefs.current = DEATH_EXPLOSION_DELAYS_MS.map(delay =>
        setTimeout(() => playExplosion(), delay),
      );

      // Fade out boss music slowly over 5 seconds
      fadeOutBossMusicSlowly();

      // Reset death animation after it completes
      deathAnimationRef.current = setTimeout(() => {
        setIsDeathAnimationActive(false);
      }, DEATH_ANIMATION_MS);
    }

    // Reset if boss is no longer defeated (new level)
    if (!boss.defeated && deathAnimationStarted) {
      setDeathAnimationStarted(false);
      setIsDeathAnimationActive(false);
      if (deathAnimationRef.current) {
        clearTimeout(deathAnimationRef.current);
        deathAnimationRef.current = null;
      }
    }
  }, [boss.defeated, deathAnimationStarted, playExplosion, fadeOutBossMusicSlowly]);

  // Flash and explode on each of your server-confirmed hits (boss_hit animations only:
  // the boss's own projectile hits on players also live in attackAnimations).
  useEffect(() => {
    const hits = attackAnimations.filter(a => a.kind === 'boss_hit');
    if (hits.length > 0) {
      const latestAttack = hits[hits.length - 1];

      // Only trigger flicker for new attacks, not repeated renders
      if (latestAttack.id !== lastProcessedAttackId.current) {
        lastProcessedAttackId.current = latestAttack.id;
        setIsDamaged(true);

        // Play explosion sound using central audio store
        playExplosion();

        if (timeoutRef.current) {
          clearTimeout(timeoutRef.current);
        }
        timeoutRef.current = setTimeout(() => {
          setIsDamaged(false);
          timeoutRef.current = null;
        }, HIT_FLASH_MS);
      }
    }
  }, [attackAnimations, playExplosion]);

  /** The flash of your own click, before the server answers. */
  const flash = useCallback(() => {
    setIsDamaged(true);
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
    timeoutRef.current = setTimeout(() => {
      setIsDamaged(false);
      timeoutRef.current = null;
    }, CLICK_FLASH_MS);
  }, []);

  const isBossDead = boss.defeated || boss.currentHealth <= 0;

  return {
    isDamaged,
    flash,
    isDeathAnimationActive,
    isBossDead,
    activeCrit,
    clearCrit,
    hitNumbers,
    misses,
  };
}
