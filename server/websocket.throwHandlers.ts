/**
 * Socket handlers for throwing (Phase 58).
 *
 * The acting player is ALWAYS socket.data.playerId. Refusals are silent: no
 * error toast, no log line and no metric. A miss goes to the thrower's socket
 * only and carries no cause (D-08, D-21).
 */
import type { Socket } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '../shared/gameEvents.js';
import type { ThrowManager, ThrowAttempt } from './domains/ThrowManager.js';

export interface ThrowHandlerDeps {
  throwManager: Pick<ThrowManager, 'attempt' | 'setPreference'>;
}

type ThrowSocket = Pick<Socket<ClientToServerEvents, ServerToClientEvents>, 'emit'> & {
  data: { playerId?: string };
};

export function handleThrowItem(socket: ThrowSocket, data: ThrowAttempt, deps: ThrowHandlerDeps): void {
  const playerId = socket.data.playerId;
  if (!playerId) return;
  // ThrowManager announces hits and blocks itself.
  if (deps.throwManager.attempt(playerId, data).outcome !== 'miss') return;
  socket.emit('simple:throw_missed', { targetId: data.targetId, throwableId: data.throwableId });
}

export function handleSetThrowPreference(
  socket: ThrowSocket,
  data: { allowThrows: boolean },
  deps: ThrowHandlerDeps,
): void {
  const playerId = socket.data.playerId;
  if (!playerId) return;
  deps.throwManager.setPreference(playerId, data.allowThrows);
}
