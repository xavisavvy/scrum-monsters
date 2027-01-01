import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { useQuality } from '@/lib/settings/qualitySettings';

const PULSE_MS = 200;

/** True for 200 ms after `count` rises. Always false with reduced motion. */
export function useCountPulse(count: number): boolean {
  const prefersReduced = useReducedMotion();
  const reducedSetting = useQuality(s => s.animations === 'reduced');
  const reduced = !!prefersReduced || reducedSetting;
  const [seen, setSeen] = useState(count);
  /** Counts the rises, so a second one restarts the 200 ms; 0 is at rest. */
  const [pulse, setPulse] = useState(0);

  // Adjusted during render, so the first frame of a rise already pulses.
  if (count !== seen) {
    setSeen(count);
    setPulse(count > seen && !reduced ? pulse + 1 : 0);
  }

  useEffect(() => {
    if (!pulse) return;
    const id = setTimeout(() => setPulse(0), PULSE_MS);
    return () => clearTimeout(id);
  }, [pulse]);

  return pulse > 0 && !reduced;
}
