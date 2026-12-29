/**
 * Nudge: the host or a co-host reminds everyone who isn't ready or hasn't voted.
 *
 * The client sends no names. The server works out who is still missing, so a
 * nudge can't be aimed at someone who is done.
 */
import { NUDGE_COOLDOWN_MS, nudgeState } from '../shared/nudge.js';
import { canPerform } from '../shared/permissions.js';
import type { Lobby, ServerToClientEvents } from '../shared/gameEvents.js';
import { emitGameError, type GameErrorSocket } from './socketErrors.js';
import { socketLogger } from './logger.js';

export interface NudgeSocket {
  data: { playerId?: string; lobbyId?: string };
  emit: (event: 'player_nudged', payload: Parameters<ServerToClientEvents['player_nudged']>[0]) => unknown;
}

export interface NudgeDeps {
  getLobby: (lobbyId: string) => Lobby | null | undefined;
  /** Every socket on the server; one player can have two tabs open. */
  sockets: () => Iterable<NudgeSocket>;
  /** Shared by all sockets, keyed by lobby id. */
  lastNudge: Map<string, number>;
  now?: () => number;
}

export function handleNudgePlayers(socket: GameErrorSocket, deps: NudgeDeps): void {
  const { playerId, lobbyId } = socket.data;
  const lobby = lobbyId ? deps.getLobby(lobbyId) : undefined;
  if (!playerId || !lobbyId || !lobby) {
    emitGameError(socket, 'You are not in a lobby.', { event: 'nudge_players', reason: 'not_in_lobby' });
    return;
  }
  if (!canPerform(lobby, playerId, 'run_round')) {
    emitGameError(socket, 'Only the host or a co-host can nudge players.', { event: 'nudge_players', reason: 'not_host' });
    return;
  }
  const state = nudgeState(lobby);
  const targets = new Set(state?.waitingIds.filter((id) => id !== playerId));
  // The last one may have voted while the press was on its way: nothing to say.
  if (!state || targets.size === 0) return;

  const now = (deps.now ?? Date.now)();
  // Entries past their time are dropped here, so ended lobbies leave nothing behind.
  for (const [id, at] of deps.lastNudge) if (now - at >= NUDGE_COOLDOWN_MS) deps.lastNudge.delete(id);
  if (deps.lastNudge.has(lobbyId)) {
    emitGameError(
      socket,
      { message: 'Someone just nudged the team. Wait a few seconds.', code: 'nudge_cooldown' },
      { event: 'nudge_players', reason: 'rate_limited' },
    );
    return;
  }
  deps.lastNudge.set(lobbyId, now);

  const byName = lobby.players.find((p) => p.id === playerId)?.name ?? 'The host';
  for (const other of deps.sockets()) {
    if (other.data.lobbyId === lobbyId && other.data.playerId && targets.has(other.data.playerId)) {
      other.emit('player_nudged', { reason: state.reason, byName });
    }
  }
  socketLogger.info({ lobbyId, playerId, reason: state.reason, count: targets.size }, 'players nudged');
}
