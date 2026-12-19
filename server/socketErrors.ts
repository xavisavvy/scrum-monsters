import type { VoteValue } from '../shared/voteValue.js';
/**
 * Single choke point for every `game_error` sent to a client (55.1 S6).
 * Logs one warn line (ids + client-visible message only, never payload
 * bodies), counts the reason in a bounded Prometheus counter, then emits
 * the unchanged payload.
 */
import { socketLogger } from './logger.js';
import { gameErrorTotal } from './metrics.js';

export const GAME_ERROR_REASONS = [
  'rate_limited',
  'invalid_payload',
  'combat_rejected',
  'internal',
  'not_in_lobby',
  'not_found',
  'not_host',
  'wrong_phase',
  'rejected',
  'dev_disabled',
] as const;

export type GameErrorReason = (typeof GAME_ERROR_REASONS)[number];

export type GameErrorPayload = {
  message: string;
  code?: string;
  tiedValues?: VoteValue[];
};

export interface GameErrorSocket {
  id: string;
  data: { playerId?: string; lobbyId?: string };
  emit: (event: 'game_error', payload: GameErrorPayload) => unknown;
}

let getLobbyPhase: ((lobbyId: string) => string | undefined) | undefined;

export function configureGameErrorContext(opts: {
  getLobbyPhase: (lobbyId: string) => string | undefined;
}): void {
  getLobbyPhase = opts.getLobbyPhase;
}

export function emitGameError(
  socket: GameErrorSocket,
  payload: GameErrorPayload | string,
  ctx: { event: string; reason: GameErrorReason }
): void {
  const body: GameErrorPayload = typeof payload === 'string' ? { message: payload } : payload;
  const { lobbyId, playerId } = socket.data ?? {};

  let gamePhase: string | undefined;
  if (lobbyId && getLobbyPhase) {
    try {
      gamePhase = getLobbyPhase(lobbyId);
    } catch {
      gamePhase = undefined;
    }
  }

  socketLogger.warn(
    {
      event: ctx.event,
      reason: ctx.reason,
      lobbyId,
      playerId,
      socketId: socket.id,
      gamePhase,
      message: body.message,
      code: body.code,
    },
    'game_error sent to client'
  );
  gameErrorTotal.inc({ reason: ctx.reason });
  socket.emit('game_error', body);
}
