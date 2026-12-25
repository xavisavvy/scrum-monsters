import { useEffect, useState } from 'react';
import { useGameState } from '@/lib/stores/useGameState';
import { EFFECT_UI } from '@/lib/bossMechanicsUi';
import { useHasVoted, usePhasedOutSeconds, useSpecialWarningText } from './BossStatusRow';

function useScreenSize() {
  const [size, setSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return size;
}

interface BossStatusStripProps {
  /** Whether the voting panel is open. */
  panelOpen: boolean;
  /** CSS width of the open panel where it sits on the right (landscape). */
  panelWidth: string;
}

/**
 * Phase 59: on phones the timer, buttons or voting panel can cover the boss
 * card's status row, so a short copy shows beside the ability buttons. The row
 * carries the accessible text; this is hidden from screen readers.
 */
export function BossStatusStrip({ panelOpen, panelWidth }: BossStatusStripProps) {
  const warning = useSpecialWarningText();
  const phasedSeconds = usePhasedOutSeconds();
  const defeated = useGameState(s => !!s.currentLobby?.boss?.defeated);
  const hasVoted = useHasVoted();
  const { width, height } = useScreenSize();

  const portrait = height >= width;
  const phone = width < 768 || (!portrait && height <= 500);
  // Before voting, a portrait phone shows only the vote cards.
  const covered = portrait && width < 768 && !hasVoted;
  if (!phone || covered) return null;

  const chipSeconds = defeated ? null : phasedSeconds;
  if (!warning && chipSeconds === null) return null;

  return (
    <div
      data-testid="boss-status-strip"
      aria-hidden="true"
      className={`fixed z-40 pointer-events-none overflow-hidden rounded border-2 bg-black bg-opacity-70 p-1 ${
        warning ? '' : 'border-indigo-300 text-indigo-100'
      }`}
      style={{
        left: 'calc(168px + env(safe-area-inset-left))',
        top: 'max(208px, calc(var(--boss-card-bottom, 0px) + 8px))',
        right: !portrait && panelOpen ? `calc(${panelWidth} + 8px)` : '8px',
        maxHeight: 60,
        ...(warning && { borderColor: '#f5f5f5', color: '#f5f5f5' }),
      }}
    >
      <p className="line-clamp-3 text-xs leading-4">
        {warning
          ? warning.strip
          : `${EFFECT_UI.phased_out.glyph} ${EFFECT_UI.phased_out.caption(chipSeconds!)}`}
      </p>
    </div>
  );
}
