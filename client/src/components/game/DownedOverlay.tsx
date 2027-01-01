import { useEffect, useState } from 'react';
import { AVATAR_CLASSES } from '@shared/gameEvents';

interface DownedOverlayProps {
  /** Epoch ms when the server's down timer ends (client copy, from combat:player_downed). */
  reviveEndsAt?: number;
  /** The phone's smaller banner: at most 96px tall, at the top of its box. */
  compact?: boolean;
  /** Revived once already this fight, so a Revive token would refuse you. */
  alreadyRevived?: boolean;
}

const TICK_MS = 250;

const HEALER_NAMES = Object.values(AVATAR_CLASSES)
  .filter(c => c.role === 'healer')
  .map(c => c.name);

function joinWithOr(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
}

function secondsLeft(reviveEndsAt: number | undefined): number | null {
  if (reviveEndsAt === undefined) return null;
  return Math.max(0, Math.ceil((reviveEndsAt - Date.now()) / 1000));
}

/**
 * Banner for the local downed player: how long the revive window has left and who can
 * revive them. Owns its own tick so PlayerController does not re-render every 250ms.
 */
export function DownedOverlay({ reviveEndsAt, compact, alreadyRevived }: DownedOverlayProps) {
  const [remaining, setRemaining] = useState<number | null>(() => secondsLeft(reviveEndsAt));

  useEffect(() => {
    setRemaining(secondsLeft(reviveEndsAt));
    if (reviveEndsAt === undefined) return;
    if (reviveEndsAt <= Date.now()) return;
    const id = setInterval(() => {
      const left = secondsLeft(reviveEndsAt);
      setRemaining(left);
      if (left === 0) clearInterval(id);
    }, TICK_MS);
    return () => clearInterval(id);
  }, [reviveEndsAt]);

  const expired = remaining === 0;
  const healers = `A healer can revive you: ${joinWithOr(HEALER_NAMES)}`;
  // The phone's sentence is short enough to keep the banner within 96px at 320 wide.
  const cue = alreadyRevived
    ? healers
    : compact
      ? 'Healers and Revive tokens can revive you.'
      : `${healers}. So can a Revive token.`;

  return (
    <div
      data-testid="downed-overlay"
      data-no-shoot
      role="status"
      aria-live="polite"
      data-over-boss={compact ? '' : undefined}
      className={`absolute left-1/2 -translate-x-1/2 z-50 pointer-events-none text-center bg-black bg-opacity-80 border-2 border-red-500 rounded-lg ${
        compact ? 'top-1 w-max max-w-[calc(100%-16px)] px-2 py-1' : 'top-6 px-6 py-3'
      }`}
    >
      <div className={`text-red-400 font-bold ${compact ? 'text-sm' : 'text-lg'}`}>You're down!</div>
      {expired ? (
        <div className={`text-white ${compact ? 'text-xs' : 'text-sm'}`}>You've been knocked out of this fight.</div>
      ) : (
        <>
          {remaining !== null && (
            <div className={`text-white ${compact ? 'text-xs' : 'text-sm'}`}>
              Revive window: <span data-testid="downed-countdown">{remaining}</span>s
            </div>
          )}
          <div className="text-gray-300 text-xs" data-testid="downed-cue">{cue}</div>
        </>
      )}
    </div>
  );
}
