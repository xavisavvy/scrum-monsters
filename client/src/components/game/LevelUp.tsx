import { useEffect } from 'react';
import { useReducedMotion } from 'framer-motion';
import { useQuality } from '@/lib/settings/qualitySettings';
import { useAudio } from '@/lib/stores/useAudio';
import { useBossIntro } from '@/lib/stores/useBossIntro';
import { useGameState } from '@/lib/stores/useGameState';
import { useProgression } from '@/lib/stores/useProgression';
import './LevelUp.css';

export const LEVEL_UP_MS = 2000;

/**
 * The level to celebrate right now, or null. A level gained as a ticket ends
 * waits for the next battle, and there for the boss's intro card to close.
 */
function useLevelUpNow(): number | null {
  const level = useProgression(s => (s.levelUp?.active ? s.levelUp.newLevel : null));
  const inBattle = useGameState(s => s.currentLobby?.gamePhase === 'battle');
  const introId = useGameState(s => s.currentLobby?.bossIntro?.bossId);
  // The card opens a moment after the battle mounts, so a boss it has yet to
  // introduce counts too.
  const introPending = useBossIntro(s => s.openBossId !== null || (!!introId && !s.dismissed.has(introId)));
  return inBattle && !introPending ? level : null;
}

/**
 * Darkens the lair while you level up. It goes right above the lair picture, so
 * the boss and the heroes stay bright. Mount it once: it also plays the sound,
 * tells screen readers, and ends the level-up.
 */
export function LevelUpShade() {
  const level = useLevelUpNow();
  const showing = level !== null;

  useEffect(() => {
    if (level === null) return;
    useAudio.getState().playLevelUp();
    const timer = setTimeout(() => useProgression.getState().clearLevelUp(), LEVEL_UP_MS);
    return () => clearTimeout(timer);
  }, [level]); // a second level gets its own sound and full time

  return (
    <>
      <div className={`lu-shade${showing ? ' lu-shade-on' : ''}`} data-testid="level-up-shade" aria-hidden="true" />
      <span role="status" className="sr-only">{showing ? `Level up! You are level ${level}.` : ''}</span>
    </>
  );
}

/** Floats over your own hero. The parent puts it: its bottom middle is at 0, 0. */
export function LevelUpTag() {
  const level = useLevelUpNow();
  const prefersReduced = useReducedMotion();
  const animations = useQuality(s => s.animations);
  if (level === null) return null;
  const still = prefersReduced || animations === 'reduced';

  return (
    <div className="lu-anchor" data-testid="level-up-tag" data-over-boss="" aria-hidden="true">
      <div className={`lu-tag${still ? '' : ' lu-motion'}`}>
        LEVEL UP!
        <span className="lu-level">Lv {level}</span>
      </div>
    </div>
  );
}
