/**
 * Socket handlers for host handoff and co-host management (55.1-22, D-15..D-17).
 *
 * The acting player is ALWAYS socket.data.playerId; the payload carries only
 * the target. Authorization is enforced by SessionManager via canPerform, so
 * there is deliberately no second isHost check here (single rule).
 */
import type { SessionManager } from './domains/SessionManager.js';
import { PlayerNotHostError, PlayerNotFoundError } from './errors/SessionErrors.js';
import { emitGameError, type GameErrorSocket, type GameErrorReason } from './socketErrors.js';
import { socketLogger } from './logger.js';

export interface HostHandlerDeps {
  sessionManager: Pick<SessionManager, 'transferHost' | 'addCoHost' | 'removeCoHost' | 'getLobby'>;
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
