import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { useComboDismiss } from '@/lib/hooks/useComboDismiss';
import { useLimitBreak } from '@/lib/hooks/useLimitBreak';
import { useQuality } from '@/lib/settings/qualitySettings';
import './phone-discussion.css';

/** Gap between the combo line and the first toast under it. */
const TOAST_GAP_PX = 4;

/**
 * The team attack countdown and the combo, inside the boss sprite box (D-16).
 * The box is a button during battle, so this holds only spans and no controls.
 */
export function LimitBreak() {
  const countdown = useLimitBreak();
  const { combo, visible } = useComboDismiss();
  const prefersReduced = useReducedMotion();
  const reducedSetting = useQuality(s => s.animations === 'reduced');
  const motion = !prefersReduced && !reducedSetting;

  // Set after mounting, so it is read; the seconds themselves are not.
  const active = countdown?.active ?? false;
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => setAnnouncement(active ? 'Limit Break' : ''), [active]);

  const comboText = combo
    ? `${combo.comboName}! ${combo.damageMultiplier.toFixed(1)}x${combo.missed ? ' MISS' : ''}`
    : '';

  // A class combo comes with a toast for each ability in it, and toasts open at the
  // top of this box: push them below the line while it shows.
  const comboRef = useRef<HTMLSpanElement>(null);
  const comboAlone = !!combo && visible && !countdown;
  useLayoutEffect(() => {
    if (!comboAlone || !comboRef.current) return;
    const root = document.documentElement;
    const measure = () => {
      if (comboRef.current) root.style.setProperty('--phone-toast-clear', `${comboRef.current.offsetHeight + TOAST_GAP_PX}px`);
    };
    measure();
    // Turning the phone can wrap the line differently.
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      root.style.removeProperty('--phone-toast-clear');
    };
  }, [comboAlone, comboText]);

  return (
    <>
      <span role="status" className="sr-only">{announcement}</span>
      {(countdown || combo) && (
        <span
          className={`lb${countdown ? ' lb-counting' : ''}${motion ? ' lb-motion' : ''}`}
          data-testid="limit-break"
          data-over-boss=""
        >
          {countdown ? (
            <span className="lb-stack">
              <span
                className={`lb-line${countdown.dropping ? ' lb-dropping' : ''}${!countdown.dropping && !visible ? ' lb-faded' : ''}`}
                data-testid="limit-break-line"
              >
                {countdown.dropping ? 'Multiplier dropping!' : comboText}
              </span>
              <span className="lb-label">LIMIT BREAK</span>
              <span
                // A new element each second, so the scale plays again.
                key={countdown.count}
                className={countdown.active ? 'lb-number' : 'lb-number lb-strike'}
                data-testid="limit-break-count"
              >
                {countdown.count}
              </span>
              <span className="lb-damage">Damage {countdown.multiplier}</span>
            </span>
          ) : (
            <span ref={comboRef} className={`lb-line lb-combo${visible ? '' : ' lb-faded'}`} data-testid="limit-break-line">
              {comboText}
            </span>
          )}
        </span>
      )}
    </>
  );
}
