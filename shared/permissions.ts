/**
 * Single source of truth for host / co-host permissions (D-16, D-17).
 *
 * Roles are derived from lobby.hostId and lobby.coHostIds, never from
 * player.isHost (which can go stale after a promotion).
 *
 * Identity rule: server callers MUST pass `socket.data.playerId` as playerId,
 * never an id taken from an event payload (Security H-2, see the
 * advancePhaseNow comment in server/websocket.ts).
 */

export type HostAction =
  | 'transfer_host' | 'manage_co_hosts' | 'youtube' // host only
  | 'manage_tickets' | 'manage_teams' | 'run_round' // host + co-hosts
  | 'lobby_settings' | 'end_game';

export const HOST_ONLY_ACTIONS: readonly HostAction[] = ['transfer_host', 'manage_co_hosts', 'youtube'];

export function isCoHost(
  lobby: { coHostIds?: readonly string[] } | null | undefined,
  playerId: string | null | undefined,
): boolean {
  if (!lobby || !playerId) return false;
  return (lobby.coHostIds ?? []).includes(playerId);
}

export function canPerform(
  lobby: { hostId: string; coHostIds?: readonly string[] } | null | undefined,
  playerId: string | null | undefined,
  action: HostAction,
): boolean {
  if (!lobby || !playerId) return false;
  if (lobby.hostId === playerId) return true;
  if (HOST_ONLY_ACTIONS.includes(action)) return false;
  return isCoHost(lobby, playerId);
}
