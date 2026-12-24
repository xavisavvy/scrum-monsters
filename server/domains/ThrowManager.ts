/**
 * ThrowManager - the only judge of a throw (Phase 58).
 *
 * Decides who may throw at whom and when, holds the rate limits and opt-outs,
 * rolls the cosmetic class moves and tallies hits for the session title.
 * Nothing here touches sockets and nothing here is persisted.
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
import {
  THROW_RULES,
  type ThrowableId,
  type ThrowOutcome,
  type ThrowTitle,
} from '../../shared/throwableTypes';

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
  /** D-17: ids of the tickets this player has voted on this session. */
  votedTickets: Set<string>;
}

interface LobbyThrowState {
  players: Map<string, PlayerThrowState>;
  /** Hits per target id this session. Keeps the name so it outlives the player. */
  tally: Map<string, { name: string; count: number }>;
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
    // A team switch can fire this twice for one ticket, so tickets are a set.
    deps.eventBus.on('estimation:vote_cast', ({ lobbyId, playerId }) => {
      // The payload has no ticket id; listeners run synchronously, so it is still current.
      const ticketId = this.deps.getLobby(lobbyId)?.currentTicket?.id;
      if (ticketId === undefined) return;
      this.playerState(this.lobbyState(lobbyId), playerId).votedTickets.add(ticketId);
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

    const announce = (outcome: ThrowOutcome, blockerClass?: AvatarClass): ThrowResult => {
      this.deps.eventBus.emit('simple:item_thrown', {
        lobbyId: lobby.id,
        throwId: randomBytes(8).toString('hex'),
        fromId: thrower.id,
        targetId: target.id,
        throwableId,
        outcome,
        ...(blockerClass ? { blockerClass } : {}),
      });
      return { outcome };
    };

    // A blocked throw counts for nothing: not the hit limit, not the title.
    const blockerClass = this.rollBlock(lobby.id, target, to);
    if (blockerClass) return announce('blocked', blockerClass);

    to.hits.push(now);
    const count = (state.tally.get(target.id)?.count ?? 0) + 1;
    state.tally.set(target.id, { name: target.name, count });
    return announce('hit');
  }

  /** D-20: remembers who does not want to be thrown at. */
  setPreference(playerId: string, allowThrows: boolean): void {
    // Players in no lobby are not stored, so the state stays bounded.
    const lobby = this.deps.getPlayerLobby(playerId);
    if (!lobby) return;
    this.playerState(this.lobbyState(lobby.id), playerId).optedOut = !allowThrows;
  }

  /** D-23, D-24: the most-hit player, or every player tied for it. */
  getTitle(lobbyId: string): ThrowTitle | undefined {
    // Summed by name: someone who leaves and rejoins gets a new id, and two
    // players in one lobby never share a name.
    const byName = new Map<string, number>();
    for (const { name, count } of this.lobbies.get(lobbyId)?.tally.values() ?? []) {
      byName.set(name, (byName.get(name) ?? 0) + count);
    }
    if (byName.size === 0) return undefined;
    const count = Math.max(...byName.values());
    const names = [...byName]
      .filter(([, hits]) => hits === count)
      .map(([name]) => name)
      .sort((a, b) => a.localeCompare(b));
    return { names, count };
  }

  /** A new game: hits and class-move unlocks start over, opt-outs stay. */
  resetSession(lobbyId: string): void {
    const state = this.lobbies.get(lobbyId);
    if (!state) return;
    state.tally.clear();
    for (const player of state.players.values()) player.votedTickets.clear();
  }

  /** D-16 to D-18: the target's class when a class move stops the throw. */
  private rollBlock(lobbyId: string, target: Player, state: PlayerThrowState): AvatarClass | undefined {
    // Read at throw time: players can change class mid-game.
    const avatarClass = target.avatarClass ?? target.avatar;
    const tier = this.deps.getMasteryTier(lobbyId, target.id, avatarClass);
    const unlocked = state.votedTickets.size >= THROW_RULES.unlockTickets || tier !== 'Novice';
    return unlocked && this.rng() < THROW_RULES.blockChance[tier] ? avatarClass : undefined;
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
      state = { players: new Map(), tally: new Map() };
      this.lobbies.set(lobbyId, state);
    }
    return state;
  }

  private playerState(lobby: LobbyThrowState, playerId: string): PlayerThrowState {
    let state = lobby.players.get(playerId);
    if (!state) {
      state = { optedOut: false, hits: [], votedTickets: new Set() };
      lobby.players.set(playerId, state);
    }
    return state;
  }
}
