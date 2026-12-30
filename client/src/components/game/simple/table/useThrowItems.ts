import { toast } from 'sonner';
import type { ThrowableId } from '@shared/throwableTypes';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useThrowPrefs } from '@/lib/settings/throwPrefs';
import { getThrowReason } from './throwEligibility';
import { useThrowStore } from './throwStore';

export interface ThrowItems {
  targetName: string;
  /** Why the items are greyed out, or null when ready. Never says who opted out. */
  reason: string | null;
  throwItem: (id: ThrowableId) => void;
}

/**
 * The rules and the send for the four items, for the desktop popover and the
 * phone's panel. Null when the viewer or the target is not in the lobby. It
 * reads the whole lobby, so call it only from something that is open.
 */
export function useThrowItems(targetId: string, onThrown: () => void): ThrowItems | null {
  const lobby = useGameState((s) => s.currentLobby);
  // Only the id: votes update lobby.players, never currentPlayer.
  const viewerId = useGameState((s) => s.currentPlayer?.id);
  const coolingDown = useThrowStore((s) => s.coolingDown);
  const flipLocked = useThrowStore((s) => s.flipLocked);
  const emit = useWebSocket((s) => s.emit);
  const isConnected = useWebSocket((s) => s.isConnected);

  const viewer = lobby?.players.find((p) => p.id === viewerId);
  const target = lobby?.players.find((p) => p.id === targetId);
  if (!lobby || !viewer || !target) return null;

  const reason = getThrowReason({ lobby, viewer, target, flipLocked, coolingDown });

  const throwItem = (throwableId: ThrowableId) => {
    if (reason) return;
    // emit() drops the event silently while disconnected, so check here.
    if (!isConnected) {
      toast.error("Couldn't throw that. Check your connection and try again.");
      return;
    }
    emit('throw_item', { targetId, throwableId });
    useThrowStore.getState().startCooldown();
    useThrowPrefs.getState().dismissHint();
    onThrown();
  };

  return { targetName: target.name, reason, throwItem };
}
