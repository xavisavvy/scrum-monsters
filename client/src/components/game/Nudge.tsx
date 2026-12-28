import { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import { NUDGE_COOLDOWN_MS, nudgeState } from '@shared/nudge';
import { RetroButton } from '@/components/ui/retro-button';
import { useCanPerform } from '@/lib/permissions';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { cn } from '@/lib/utils';

/** "2 of 5 ready", for everyone in the lobby. Nothing while you are alone. */
export function ReadyCount({ className }: { className?: string }) {
  // One string, so a boss or position update does not render this again.
  const text = useGameState((s) => {
    const state = nudgeState(s.currentLobby);
    if (state?.reason !== 'ready' || state.total < 2) return null;
    const ready = state.total - state.waitingIds.length;
    return ready === state.total ? `All ${ready} ready` : `${ready} of ${state.total} ready`;
  });
  if (!text) return null;
  return <p data-testid="ready-count" className={className}>{text}</p>;
}

/**
 * For the host and co-hosts: reminds everyone who isn't ready (lobby) or hasn't
 * voted (round). Gone when nobody else is missing. `compact` is a bell and the
 * number, for the phone bars.
 */
export function NudgeButton({ compact = false, className }: { compact?: boolean; className?: string }) {
  const canNudge = useCanPerform('run_round');
  const emit = useWebSocket((s) => s.emit);
  const reason = useGameState((s) => nudgeState(s.currentLobby)?.reason);
  const count = useGameState(
    (s) => nudgeState(s.currentLobby)?.waitingIds.filter((id) => id !== s.currentPlayer?.id).length ?? 0,
  );
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!sent) return;
    const timer = setTimeout(() => setSent(false), NUDGE_COOLDOWN_MS);
    return () => clearTimeout(timer);
  }, [sent]);

  if (!canNudge || !reason || count === 0) return null;

  const who = `${count} ${count === 1 ? 'player' : 'players'}`;
  const why = reason === 'ready' ? (count === 1 ? "who isn't ready" : "who aren't ready")
    : count === 1 ? "who hasn't voted" : "who haven't voted";
  return (
    <RetroButton
      variant="secondary"
      size="sm"
      data-testid="nudge-button"
      aria-label={sent ? 'Nudge sent' : `Nudge ${who} ${why}`}
      title={`Nudge ${who} ${why}`}
      // Not `disabled`: that would drop keyboard focus for the ten seconds.
      aria-disabled={sent}
      onClick={() => {
        if (sent) return;
        setSent(true);
        emit('nudge_players');
      }}
      className={cn('min-h-[44px] shrink-0 whitespace-nowrap', sent && 'opacity-60', compact && 'phone-focus !px-1.5', className)}
    >
      <span className={cn('flex items-center justify-center', compact ? 'gap-1' : 'gap-1.5')}>
        <BellRing className={cn('shrink-0', compact ? 'h-4 w-4' : 'h-5 w-5')} aria-hidden="true" />
        {sent ? (compact ? '✓' : 'Nudged') : compact ? count : <><span className="nudge-word">Nudge</span> {count}</>}
      </span>
    </RetroButton>
  );
}
