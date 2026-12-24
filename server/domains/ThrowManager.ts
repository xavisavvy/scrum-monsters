/**
 * ThrowManager - the only judge of a throw (Phase 58).
 *
 * Decides who may throw at whom and when, holds the rate limits and keeps the
 * opt-outs. Nothing here touches sockets and nothing here is persisted.
 *
 * Privacy (D-08, D-21): an opted-out target and a target at the hit limit share
 * one branch and one answer. Opt-outs live only in this class, and it writes no
 * logs.
 */
import { randomBytes } from 'node:crypto';
import type { ScopedEventBus } from '../events';
import { TokenBucket } from '../middleware/socketRateLimiter';
import type { AvatarClass, Lobby, Player } from '../../shared/gameEvents';
import type { MasteryTier } from '../../shared/classMasteryTypes';
import { isSimpleMode } from '../../shared/gameMode';
import { THROW_RULES, type ThrowableId } from '../../shared/throwableTypes';

export interface ThrowManagerDeps {
  eventBus: ScopedEventBus;
  getPlayerLobby: (playerId: string) => Lobby | null;
  getLobby: (lobbyId: string) => Lobby | null;
  getMasteryTier: (lobbyId: string, playerId: string, c: AvatarClass) => MasteryTier;
  now?: () => number;
  rng?: () => number;
}

export interface ThrowAttempt {
  targetId: string;
  throwableId: ThrowableId;
}

/** 'ignored' and 'miss' announce nothing; only the thrower is told about a miss. */
export interface ThrowResult {
  outcome: 'ignored' | 'miss' | 'hit' | 'blocked';
}

interface PlayerThrowState {
  optedOut: boolean;
  lastThrowAt?: number;
  /** When recent hits on this player landed, oldest first. */
  hits: number[];
}

interface LobbyThrowState {
  players: Map<string, PlayerThrowState>;
  bucket?: TokenBucket;
  revealedAt?: number;
}

export class ThrowManager {
  private readonly lobbies = new Map<string, LobbyThrowState>();
  private readonly now: () => number;
  private readonly rng: () => number;

  constructor(private readonly deps: ThrowManagerDeps) {
    // Wrapped, not captured, so fake timers and a stubbed Math.random still apply.
    this.now = deps.now ?? (() => Date.now());
    this.rng = deps.rng ?? (() => Math.random());

    deps.eventBus.on('session:phase_changed', ({ lobbyId, newPhase }) => {
      if (newPhase === 'discussion') {
        this.lobbyState(lobbyId).revealedAt = this.now();
        return;
      }
      const state = this.lobbies.get(lobbyId);
      if (state) state.revealedAt = undefined;
    });
    deps.eventBus.on('session:player_left', ({ lobbyId, playerId }) => {
      this.lobbies.get(lobbyId)?.players.delete(playerId);
    });
    deps.eventBus.on('session:lobby_destroyed', ({ lobbyId }) => {
      this.lobbies.delete(lobbyId);
    });
  }

  /** Decides one throw. `throwerId` must come from the socket session, never the payload. */
  attempt(throwerId: string, { targetId, throwableId }: ThrowAttempt): ThrowResult {
    // The target is looked up only inside the thrower's own lobby.
    const lobby = this.deps.getPlayerLobby(throwerId);
    const thrower = lobby?.players.find((p) => p.id === throwerId);
    const target = lobby?.players.find((p) => p.id === targetId);
    if (!lobby || !thrower || !target || !this.isEligible(lobby, thrower, target)) {
      return { outcome: 'ignored' };
    }

    const now = this.now();
    const state = this.lobbyState(lobby.id);
    const from = this.playerState(state, thrower.id);
    if (from.lastThrowAt !== undefined && now - from.lastThrowAt < THROW_RULES.serverCooldownMs) {
      return { outcome: 'ignored' };
    }
    from.lastThrowAt = now;

    state.bucket ??= new TokenBucket(THROW_RULES.lobbyBurst, THROW_RULES.lobbyPerSecond, now);
    if (!state.bucket.tryRemove(now)) return { outcome: 'ignored' };

    // D-08, D-21: one condition for both causes, so they cannot diverge.
    const to = this.playerState(state, target.id);
    if (to.optedOut || this.recentHits(to, now) >= THROW_RULES.hitLimit) {
      return { outcome: 'miss' };
    }

    to.hits.push(now);
    this.deps.eventBus.emit('simple:item_thrown', {
      lobbyId: lobby.id,
      throwId: randomBytes(8).toString('hex'),
      fromId: thrower.id,
      targetId: target.id,
      throwableId,
      outcome: 'hit',
    });
    return { outcome: 'hit' };
  }

  /** D-20: remembers who does not want to be thrown at. */
  setPreference(playerId: string, allowThrows: boolean): void {
    // Players in no lobby are not stored, so the state stays bounded.
    const lobby = this.deps.getPlayerLobby(playerId);
    if (!lobby) return;
    this.playerState(this.lobbyState(lobby.id), playerId).optedOut = !allowThrows;
  }

  private isEligible(lobby: Lobby, thrower: Player, target: Player): boolean {
    return (
      isSimpleMode(lobby) &&
      lobby.estimationSettings?.throwingEnabled !== false &&
      this.isWindowOpen(lobby) &&
      thrower.id !== target.id &&
      (thrower.team === 'spectators' || thrower.hasSubmittedScore) &&
      target.team !== 'spectators' &&
      target.hasSubmittedScore &&
      !lobby.offlinePlayerIds?.includes(target.id)
    );
  }

  /** D-05: while voting (no reveal countdown), and in discussion once the cards have flipped. */
  private isWindowOpen(lobby: Lobby): boolean {
    if (lobby.gamePhase === 'battle') return !lobby.revealCountdown;
    if (lobby.gamePhase !== 'discussion') return false;
    const revealedAt = this.lobbies.get(lobby.id)?.revealedAt;
    return revealedAt === undefined || this.now() - revealedAt >= THROW_RULES.flipLockMs;
  }

  /** Drops hits older than the window and returns how many are left. */
  private recentHits(player: PlayerThrowState, now: number): number {
    player.hits = player.hits.filter((at) => now - at <= THROW_RULES.hitWindowMs);
    return player.hits.length;
  }

  private lobbyState(lobbyId: string): LobbyThrowState {
    let state = this.lobbies.get(lobbyId);
    if (!state) {
      state = { players: new Map() };
      this.lobbies.set(lobbyId, state);
    }
    return state;
  }

  private playerState(lobby: LobbyThrowState, playerId: string): PlayerThrowState {
    let state = lobby.players.get(playerId);
    if (!state) {
      state = { optedOut: false, hits: [] };
      lobby.players.set(playerId, state);
    }
    return state;
  }
}
