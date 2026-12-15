import { useGameState } from '@/lib/stores/useGameState';
import { isCoHost } from '@shared/permissions';

/** Host `*` or Co-host text badge for a player, derived from the live lobby. */
export function RoleBadge({ playerId }: { playerId: string }) {
  const role = useGameState((s): 'host' | 'cohost' | null => {
    const lobby = s.currentLobby;
    if (!lobby) return null;
    if (lobby.hostId === playerId) return 'host';
    return isCoHost(lobby, playerId) ? 'cohost' : null;
  });

  if (role === 'host') {
    return (
      <span className="text-yellow-400" aria-label="Host" title="Host">
        *
      </span>
    );
  }
  if (role === 'cohost') {
    return (
      <span
        className="text-xs text-yellow-400 border border-yellow-400/60 rounded px-1"
        aria-label="Co-host"
      >
        Co-host
      </span>
    );
  }
  return null;
}
