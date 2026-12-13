// Re-export shared types for client use
export * from '../../../shared/gameEvents.js';

import type { Socket } from 'socket.io-client';

// Client-specific types
export interface GameClient {
  socket: Socket;
  playerId?: string;
  lobbyId?: string;
  isConnected: boolean;
}

export interface AttackAnimation {
  id: string;
  playerId: string;
  damage: number;
  timestamp: number;
  x: number;
  y: number;
  /**
   * 'boss_hit': your own hit on the boss, from combat:boss_damaged with the damage the
   * server applied. x/y are pixel offsets from the top centre of the boss sprite.
   */
  kind?: 'boss_hit';
  /** boss_hit only: the hit was a crit, so the CRIT! popup shows it instead of a number. */
  isCrit?: boolean;
}

export interface SoundEffect {
  name: string;
  src: string;
  volume: number;
}
