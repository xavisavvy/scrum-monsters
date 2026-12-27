import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { useGameState, BOSS_EFFECT_KEY } from '@/lib/stores/useGameState';
import { usePhasedOutSeconds } from '@/components/game/BossStatusRow';
import { useQuality } from '@/lib/settings/qualitySettings';

const PHASED_OPACITY = 0.35;
const PHASE_FADE_MS = 200;
/** Return speed when the team attack breaks the phase-out early. */
const PHASE_BREAK_MS = 120;
const PHASE_GLITCH_MS = 500;

/**
 * Phase 59 D-03: how the sprite looks around a phase-out. Reduced animations
 * keeps the fade and drops the jitter and glitch.
 */
export function usePhaseLook(isBossDead: boolean) {
  const effect = useGameState(s =>
    s.activeEffects[BOSS_EFFECT_KEY]?.find(e => e.effectType === 'phased_out'),
  );
  const warned = useGameState(s => s.specialWarning?.kind === 'phase_out');
  const live = usePhasedOutSeconds() !== null;
  const prefersReduced = useReducedMotion();
  const animations = useQuality(s => s.animations);
  const reduced = !!prefersReduced || animations === 'reduced';

  const state: 'solid' | 'warning' | 'out' = isBossDead
    ? 'solid'
    : live ? 'out' : warned ? 'warning' : 'solid';

  // An effect removed well before its expiry was broken by the team attack.
  const [previous, setPrevious] = useState(effect);
  const [fadeMs, setFadeMs] = useState(PHASE_FADE_MS);
  if (previous !== effect) {
    setPrevious(effect);
    const brokenEarly = !effect && !!previous && previous.expiresAt - Date.now() > 300;
    setFadeMs(brokenEarly ? PHASE_BREAK_MS : PHASE_FADE_MS);
  }

  // Glitch only at the start: a reconnect halfway through shows the fade alone.
  const startedAt = state === 'out' && !reduced ? effect?.startedAt : undefined;
  const [glitching, setGlitching] = useState(false);
  useEffect(() => {
    if (startedAt === undefined) return;
    const remaining = PHASE_GLITCH_MS - (Date.now() - startedAt);
    if (remaining <= 0) return;
    setGlitching(true);
    const id = setTimeout(() => setGlitching(false), remaining);
    return () => {
      clearTimeout(id);
      setGlitching(false);
    };
  }, [startedAt]);

  const jitter = state === 'warning' && !reduced;
  return {
    state,
    glitching,
    className: glitching ? 'relative boss-phase-glitch' : jitter ? 'boss-phase-jitter' : '',
    style: {
      opacity: state === 'out' ? PHASED_OPACITY : 1,
      transition: `opacity ${fadeMs}ms linear`,
    },
  };
}
