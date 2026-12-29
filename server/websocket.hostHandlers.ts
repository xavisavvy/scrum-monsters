/**
 * Socket handlers for host handoff and co-host management (55.1-22, D-15..D-17),
 * and for removing an offline player (Phase 64).
 *
 * The acting player is ALWAYS socket.data.playerId; the payload carries only
 * the target. Authorization is enforced by SessionManager via canPerform, so
 * there is deliberately no second isHost check here (single rule).
 */
import type { SessionManager } from './domains/SessionManager.js';
import { PlayerNotHostError, PlayerNotFoundError, LobbyNotFoundError, SessionError } from './errors/SessionErrors.js';
import { emitGameError, type GameErrorSocket, type GameErrorReason, type GameErrorPayload } from './socketErrors.js';
import { socketLogger } from './logger.js';

export interface HostHandlerDeps {
  sessionManager: Pick<SessionManager, 'transferHost' | 'addCoHost' | 'removeCoHost' | 'removeOfflinePlayer' | 'getLobby'>;
}

const NOT_ALLOWED_COPY = 'Only the host can do that. Ask the host to do this.';
const TRANSFER_FAILED_COPY = "Couldn't change the host. Try again.";
const CO_HOST_FAILED_COPY = "Couldn't update co-hosts. Try again.";

type HostEvent = 'transfer_host' | 'add_co_host' | 'remove_co_host';

function run(
  socket: GameErrorSocket,
  data: { targetPlayerId: string },
  event: HostEvent,
  failureCopy: string,
  action: (lobbyId: string, actorId: string, targetId: string) => void,
): void {
  const actorId = socket.data.playerId;
  const lobbyId = socket.data.lobbyId;
  if (!actorId || !lobbyId) {
    emitGameError(socket, { message: failureCopy }, { event, reason: 'not_in_lobby' });
    return;
  }
  const targetPlayerId = data?.targetPlayerId;
  try {
    action(lobbyId, actorId, targetPlayerId);
    socketLogger.info({ lobbyId, actorId, targetPlayerId, event }, 'host role change');
  } catch (err) {
    let reason: GameErrorReason = 'rejected';
    let message = failureCopy;
    if (err instanceof PlayerNotHostError) {
      reason = 'not_host';
      message = NOT_ALLOWED_COPY;
    } else if (err instanceof PlayerNotFoundError) {
      reason = 'not_found';
    }
    emitGameError(socket, { message }, { event, reason });
  }
}

export function handleTransferHost(
  socket: GameErrorSocket,
  data: { targetPlayerId: string },
  deps: HostHandlerDeps,
): void {
  run(socket, data, 'transfer_host', TRANSFER_FAILED_COPY, (l, a, t) => {
    deps.sessionManager.transferHost(l, a, t);
  });
}

export function handleAddCoHost(
  socket: GameErrorSocket,
  data: { targetPlayerId: string },
  deps: HostHandlerDeps,
): void {
  run(socket, data, 'add_co_host', CO_HOST_FAILED_COPY, (l, a, t) => {
    deps.sessionManager.addCoHost(l, a, t);
  });
}

export function handleRemoveCoHost(
  socket: GameErrorSocket,
  data: { targetPlayerId: string },
  deps: HostHandlerDeps,
): void {
  run(socket, data, 'remove_co_host', CO_HOST_FAILED_COPY, (l, a, t) => {
    deps.sessionManager.removeCoHost(l, a, t);
  });
}

/** Why a removal was refused, in the UI-SPEC's words (Phase 64). */
function removalRefusal(err: unknown, name: string): { payload: GameErrorPayload; reason: GameErrorReason } {
  const failed = { message: `Couldn't remove ${name}. Try again.` };
  if (err instanceof PlayerNotHostError) {
    return { payload: { message: 'Only the host or a co-host can do that.' }, reason: 'not_host' };
  }
  if (err instanceof LobbyNotFoundError || err instanceof PlayerNotFoundError) {
    return { payload: failed, reason: 'not_in_lobby' };
  }
  switch (err instanceof SessionError ? err.code : undefined) {
    case 'TARGET_IS_CO_HOST':
      return { payload: { message: 'Only the host can remove a co-host.' }, reason: 'not_host' };
    case 'TARGET_IS_HOST':
      return { payload: { message: "The host can't be removed." }, reason: 'rejected' };
    case 'TARGET_ONLINE':
      // The code matches the client's own "back online" toast, so it shows once.
      return { payload: { message: `${name} is back online.`, code: 'target_online' }, reason: 'rejected' };
    case 'WRONG_PHASE':
      return { payload: failed, reason: 'wrong_phase' };
    default:
      return { payload: failed, reason: 'rejected' };
  }
}

/** Synchronous on purpose, so a reconnect can't land half way through (SC4). */
export function handleRemovePlayer(
  socket: GameErrorSocket,
  data: { targetPlayerId: string },
  deps: HostHandlerDeps,
): void {
  const event = 'remove_player';
  const actorId = socket.data.playerId;
  const lobbyId = socket.data.lobbyId;
  if (!actorId || !lobbyId) {
    emitGameError(socket, { message: "Couldn't remove that player. Try again." }, { event, reason: 'not_in_lobby' });
    return;
  }
  const targetPlayerId = data?.targetPlayerId;
  // Only the actor's own lobby is searched, and before the removal.
  const name =
    deps.sessionManager.getLobby(lobbyId)?.players.find((p) => p.id === targetPlayerId)?.name ?? 'that player';
  try {
    if (deps.sessionManager.removeOfflinePlayer(lobbyId, actorId, targetPlayerId) === 'removed') {
      socketLogger.info({ lobbyId, actorId, targetPlayerId, event }, 'offline player removed');
    }
  } catch (err) {
    const { payload, reason } = removalRefusal(err, name);
    emitGameError(socket, payload, { event, reason });
  }
}
