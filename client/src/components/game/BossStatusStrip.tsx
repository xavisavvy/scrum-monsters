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

  // Above the bottom HUD (z-index 100, retro.css): on a short landscape phone the boss
  // card reaches down into it, so that is where the strip lands.
  return (
    <div
      data-testid="boss-status-strip"
      aria-hidden="true"
      className={`fixed z-[101] pointer-events-none overflow-hidden rounded border-2 bg-black bg-opacity-70 p-1 ${
        warning ? '' : 'border-indigo-300 text-indigo-100'
      }`}
      style={{
        // Right of the ability buttons. A boss name that wraps makes the card tall enough
        // to push the strip down beside the item bar (288px down, 208px across), so it
        // then starts past that too. 220px = 288 - the 60px strip - the 8px gap.
        left: 'calc(168px + env(safe-area-inset-left) + clamp(0px, (var(--boss-card-bottom, 0px) - 220px) * 48, 48px))',
        // Never past the bottom edge: at 667x375 three lines would end 1px below it.
        top: 'min(max(208px, calc(var(--boss-card-bottom, 0px) + 8px)), calc(100dvh - 60px))',
        right: !portrait && panelOpen ? `calc(${panelWidth} + 8px)` : '8px',
        maxHeight: 60,
        ...(warning && { borderColor: '#f5f5f5', color: '#f5f5f5' }),
      }}
    >
      {/* anywhere: past the item bar a long name may not fit one line. */}
      <p className="line-clamp-3 text-xs leading-4 [overflow-wrap:anywhere]">
        {warning
          ? warning.strip
          : `${EFFECT_UI.phased_out.glyph} ${EFFECT_UI.phased_out.caption(chipSeconds!)}`}
      </p>
    </div>
  );
}
