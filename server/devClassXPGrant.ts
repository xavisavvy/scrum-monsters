/**
 * Dev-only class XP grant (UAT gap, 2026-12-10).
 *
 * Lets a developer raise their current class to Expert or Master so mastery
 * abilities can be tested live. The environment check in this file is the
 * security boundary: the client button being hidden in production is not.
 */

import type { ClassMasteryManager } from './domains/ClassMasteryManager.js';
import { socketLogger, gameLogger } from './logger.js';

/**
 * Allowlist, not denylist: an unset or unexpected NODE_ENV on a deployed
 * server must fail closed.
 */
export function isDevGrantAllowed(nodeEnv: string | undefined): boolean {
  return nodeEnv === 'development' || nodeEnv === 'test';
}

/** Structural socket type so the handler is testable with a mock socket. */
interface DevGrantSocket {
  id: string;
  data: { playerId?: string; lobbyId?: string };
  emit: (event: 'game_error', payload: { message: string }) => unknown;
}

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
    socket.emit('game_error', { message: 'Dev tools are disabled on this server.' });
    return;
  }

  const { playerId, lobbyId } = socket.data;
  if (!playerId || !lobbyId) {
    socket.emit('game_error', { message: 'Join a lobby first.' });
    return;
  }

  const result = deps.classMasteryManager.grantClassXPToTier(lobbyId, playerId, data.tier);
  if (!result) {
    socket.emit('game_error', { message: 'Pick a class first.' });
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
