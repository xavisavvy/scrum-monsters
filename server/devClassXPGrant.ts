/**
 * Dev-only class XP grant (UAT gap, 2026-12-10).
 *
 * Lets a developer raise their current class to Expert or Master so mastery
 * abilities can be tested live. The environment check in this file is the
 * security boundary: the client button being hidden in production is not.
 */

import type { ClassMasteryManager } from './domains/ClassMasteryManager.js';
import { socketLogger, gameLogger } from './logger.js';
import { emitGameError, type GameErrorSocket } from './socketErrors.js';

/**
 * Allowlist, not denylist: an unset or unexpected NODE_ENV on a deployed
 * server must fail closed.
 */
export function isDevGrantAllowed(nodeEnv: string | undefined): boolean {
  return nodeEnv === 'development' || nodeEnv === 'test';
}

/** Structural socket type so the handler is testable with a mock socket. */
type DevGrantSocket = GameErrorSocket;

export interface DevGrantDeps {
  classMasteryManager: Pick<ClassMasteryManager, 'grantClassXPToTier'>;
  nodeEnv: string | undefined;
}

export function handleDevGrantClassXP(
  socket: DevGrantSocket,
  data: { tier: 'Expert' | 'Master' },
  deps: DevGrantDeps
): void {
  if (!isDevGrantAllowed(deps.nodeEnv)) {
    socketLogger.warn(
      { socketId: socket.id, nodeEnv: deps.nodeEnv },
      'Refused dev_grant_class_xp outside development/test'
    );
    emitGameError(socket, 'Dev tools are disabled on this server.', { event: 'dev_grant_class_xp', reason: 'dev_disabled' });
    return;
  }

  const { playerId, lobbyId } = socket.data;
  if (!playerId || !lobbyId) {
    emitGameError(socket, 'Join a lobby first.', { event: 'dev_grant_class_xp', reason: 'not_in_lobby' });
    return;
  }

  const result = deps.classMasteryManager.grantClassXPToTier(lobbyId, playerId, data.tier);
  if (!result) {
    emitGameError(socket, 'Pick a class first.', { event: 'dev_grant_class_xp', reason: 'rejected' });
    return;
  }

  gameLogger.info(
    {
      playerId,
      lobbyId,
      tier: data.tier,
      avatarClass: result.avatarClass,
      granted: result.granted,
    },
    'Dev class XP grant applied'
  );
}
