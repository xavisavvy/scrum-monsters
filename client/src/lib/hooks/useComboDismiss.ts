import { useEffect, useState } from 'react';
import { useComboState } from '@/lib/stores/useComboState';

const SHOW_MS = 2500;
const FADE_MS = 500;

/**
 * The combo to draw and whether it is still fully shown, and the timers that
 * end it. Call it from the one component that draws combos.
 */
export function useComboDismiss() {
  const activeCombo = useComboState(state => state.activeCombo);
  const dismissCombo = useComboState(state => state.dismissCombo);
  const [visible, setVisible] = useState(false);
  const [displayCombo, setDisplayCombo] = useState<typeof activeCombo>(null);

  useEffect(() => {
    if (activeCombo) {
      // Timed from the combo, not from this mount: the battle screen is swapped at the
      // reveal, and a banner that was already fading must not play again.
      const age = Math.max(0, Date.now() - activeCombo.timestamp);
      setDisplayCombo(activeCombo);
      setVisible(age < SHOW_MS);
      const fadeTimer = setTimeout(() => setVisible(false), Math.max(0, SHOW_MS - age));
      const closeTimer = setTimeout(() => {
        dismissCombo();
        setDisplayCombo(null);
      }, Math.max(0, SHOW_MS + FADE_MS - age));

      return () => {
        clearTimeout(fadeTimer);
        clearTimeout(closeTimer);
      };
    }
    // Dismissed elsewhere (useComboSync, or another copy of this screen): the timers
    // above are cancelled, so hide it here.
    setVisible(false);
    setDisplayCombo(null);
  }, [activeCombo, dismissCombo]);

  return { combo: displayCombo, visible };
}
