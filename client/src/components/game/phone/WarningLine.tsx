import { useEffect, useState } from 'react';
import { useGameState, BOSS_EFFECT_KEY } from '@/lib/stores/useGameState';
import { useOwnEffect } from '@/lib/hooks/useOwnEffect';
import { EFFECT_UI } from '@/lib/bossMechanicsUi';
import { useHasVoted, usePhasedOutSeconds, useSpecialWarningText } from '../BossStatusRow';

const SLOW_TICK_MS = 250;

/** The boss's attack_slow while it is live: whole seconds left and full length. */
function useSlowed(): { secondsLeft: number; durationMs: number } | null {
  const slow = useGameState(s =>
    s.activeEffects[BOSS_EFFECT_KEY]?.find(e => e.effectType === 'attack_slow'),
  );
  const [, setNow] = useState(0);

  // Tick only while the effect exists.
  useEffect(() => {
    if (!slow) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), SLOW_TICK_MS);
    return () => clearInterval(id);
  }, [slow]);

  const now = Date.now();
  return slow && slow.expiresAt > now
    ? { secondsLeft: Math.ceil((slow.expiresAt - now) / 1000), durationMs: slow.durationMs }
    : null;
}

/**
 * The one 16px line under the HP bar (D-14). It always takes its space, so a
 * warning moves nothing, and shows the first thing that applies.
 */
export function WarningLine() {
  const warning = useSpecialWarningText();
  const silenced = useOwnEffect('silenced');
  const phasedSeconds = usePhasedOutSeconds();
  const slowed = useSlowed();
  const hasVoted = useHasVoted();
  const phase = useGameState(s => s.currentLobby?.boss?.phase);
  const maxPhases = useGameState(s => s.currentLobby?.boss?.maxPhases);
  const defeated = useGameState(s => !!s.currentLobby?.boss?.defeated);

  let text = `Phase ${phase} of ${maxPhases}`;
  let color = '#d1d5db';
  if (warning) {
    text = warning.strip;
    color = '#f5f5f5';
  } else if (silenced.active) {
    text = EFFECT_UI.silenced.caption(silenced.secondsLeft);
    color = EFFECT_UI.silenced.color;
  } else if (phasedSeconds !== null && !defeated) {
    text = EFFECT_UI.phased_out.caption(phasedSeconds);
    color = EFFECT_UI.phased_out.color;
  } else if (slowed) {
    text = `Slowed ${slowed.secondsLeft}s`;
    color = '#c7d2fe';
  }

  return (
    <>
      <p data-testid="warning-line" className="pb-warning" style={{ color }}>
        {text}
      </p>
      {/* role="status" is a polite live region. Quiet until you have voted. */}
      <span className="sr-only" role="status">
        {warning && hasVoted ? warning.spoken : ''}
      </span>
      {/* Announced once when the slow starts and once when it ends, not every second. */}
      <span className="sr-only" aria-live="polite">
        {slowed ? `Boss slowed for ${Math.ceil(slowed.durationMs / 1000)} seconds` : ''}
      </span>
    </>
  );
}
