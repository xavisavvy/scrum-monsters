import { Eye } from 'lucide-react';
import { useGameState } from '@/lib/stores/useGameState';
import './phone-header.css';

/**
 * How many people only watch. One element for both orientations: a second one
 * would lose the focus when the phone turns and give throws two starts.
 */
export function WatchingButton({ onOpen }: { onOpen: () => void }) {
  const count = useGameState(
    (s) => s.currentLobby?.players?.filter((p) => p.team === 'spectators').length ?? 0,
  );
  if (count === 0) return null;

  return (
    <button
      type="button"
      className={`psh-watching phone-focus phone-tap${count > 9 ? ' psh-watching-wide' : ''}`}
      data-testid="watching-button"
      data-throw-anchor="spectators"
      aria-haspopup="dialog"
      aria-label={`${count} watching`}
      onClick={(e) => {
        // iOS does not focus a tapped button; the list returns focus to it.
        e.currentTarget.focus({ preventScroll: true });
        onOpen();
      }}
    >
      <span className="psh-watching-short">
        <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{count}</span>
      </span>
      <span className="psh-watching-words">{count} watching</span>
    </button>
  );
}
