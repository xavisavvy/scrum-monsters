import type { ReactNode } from 'react';
import { useGameState } from '@/lib/stores/useGameState';
import { useOwnEffect } from '@/lib/hooks/useOwnEffect';
import { useBossEffect, BOSS_EFFECT_SPOKEN } from '@/lib/hooks/useBossEffectSeconds';
import { EFFECT_UI } from '@/lib/bossMechanicsUi';
import { useHasVoted, usePhasedOutSeconds, useSpecialWarningText } from '../BossStatusRow';

/**
 * The one 16px line under the HP bar (D-14). It always takes its space, so a
 * warning moves nothing, and shows the first thing that applies.
 */
export function WarningLine() {
  const warning = useSpecialWarningText();
  const silenced = useOwnEffect('silenced');
  const phasedSeconds = usePhasedOutSeconds();
  const exposed = useBossEffect('exposed');
  const slowed = useBossEffect('attack_slow');
  const hasVoted = useHasVoted();
  const phase = useGameState(s => s.currentLobby?.boss?.phase);
  const maxPhases = useGameState(s => s.currentLobby?.boss?.maxPhases);
  const defeated = useGameState(s => !!s.currentLobby?.boss?.defeated);

  let text: ReactNode = `Phase ${phase} of ${maxPhases}`;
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
  } else if (exposed || slowed) {
    // Both share the line, each in its own colour, so its size and place don't change.
    text = (
      <>
        {exposed && <span style={{ color: '#2DD4BF' }}>Exposed {exposed.secondsLeft}s</span>}
        {exposed && slowed && ' \u00b7 '}
        {slowed && <span style={{ color: '#c7d2fe' }}>Slowed {slowed.secondsLeft}s</span>}
      </>
    );
    if (!exposed) color = '#c7d2fe';
    else if (!slowed) color = '#2DD4BF';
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
      {/* Each announced once when it starts and once when it ends, not every second. */}
      <span className="sr-only" aria-live="polite">
        {exposed ? BOSS_EFFECT_SPOKEN.exposed(Math.ceil(exposed.durationMs / 1000), exposed.value) : ''}
      </span>
      <span className="sr-only" aria-live="polite">
        {slowed ? BOSS_EFFECT_SPOKEN.attack_slow(Math.ceil(slowed.durationMs / 1000)) : ''}
      </span>
    </>
  );
}
