/**
 * SessionManager Domain
 *
 * Manages player sessions, lobbies, and reconnection state.
 * Owns the lifecycle of lobbies and player membership.
 *
 * Responsibilities:
 * - Create and destroy lobbies
 * - Add/remove players from lobbies
 * - Track disconnected players and reconnection tokens
 * - Host transfer on disconnection
 * - Emit session:* events for cross-domain coordination
 */

import { createHmac, randomBytes, randomInt } from 'crypto';
import { ScopedEventBus } from '../events';
import { gameLogger } from '../logger.js';
import {
  Lobby,
  Player,
  TeamType,
  DisconnectedPlayer,
  ReconnectToken,
  TimerSettings,
  JiraSettings,
  EstimationSettings,
  AvatarClass,
} from '../../shared/gameEvents';
import {
  SessionError,
  LobbyNotFoundError,
  PlayerNotFoundError,
  PlayerNotHostError,
} from '../errors/SessionErrors';
import { canPerform, canRemovePlayer, removalAllowedNow } from '../../shared/permissions';
import { isNumberedVersionOf, numberedName } from '../../shared/playerNames';
import { DEFAULT_GAME_MODE, type GameMode } from '../../shared/gameMode';

const LOBBY_CODE_CHARSET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
function generateSecureLobbyCode(): string {
  // Uniform sampling via crypto.randomInt (avoids the modulo-bias that
  // randomBytes(6).map(b => charset[b % 36]) introduces — 256 % 36 = 4,
  // so bytes 252-255 give A-D one extra mapping each). CodeQL
  // js/biased-cryptographic-random.
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += LOBBY_CODE_CHARSET[randomInt(LOBBY_CODE_CHARSET.length)];
  }
  return code;
}

function generateSecureId(): string {
  return randomBytes(8).toString('hex').substring(0, 13);
}

/**
 * Dependencies required by SessionManager
 */
export interface SessionManagerDeps {
  eventBus: ScopedEventBus;
  /** The account a player is signed in to, if any. */
  getUserId?: (playerId: string) => number | undefined;
}

/**
 * What is kept of a removed player so they can come back (Phase 64 D-05).
 * Never a role, a vote or stats, and never part of Lobby, which goes to clients.
 */
interface RemovedPlayer {
  name: string;
  avatarClass: AvatarClass;
  team: TeamType;
  seatIndex?: number;
  hasSelectedAvatar: boolean;
  userId?: number;
  /** Restored once already. The entry stays so the old token answers `removed`. */
  claimed: boolean;
}

/**
 * Optional parameters for lobby creation
 */
export interface CreateLobbyOptions {
  customLobbyId?: string;
  timerSettings?: TimerSettings;
  jiraSettings?: JiraSettings;
  estimationSettings?: EstimationSettings;
  gameMode?: GameMode;
}

/**
 * SessionManager manages player sessions, lobbies, and reconnection state
 */
export class SessionManager {
  // State Maps
  private lobbies = new Map<string, Lobby>();
  private playerToLobby = new Map<string, string>();
  private disconnectedPlayers = new Map<string, DisconnectedPlayer>();
  private reconnectTokens = new Map<string, ReconnectToken>();
  private playerActivity = new Map<string, number>();
  // Last time any client event touched a lobby. Stamped on create + on every
  // validated socket event (incl. the 25s client_heartbeat), so a lobby with
  // any connected client stays fresh. Drives the idle-lobby reaper. (H-5)
  private lobbyActivity = new Map<string, number>();
  // Lobby id -> old player id -> what to give them back. Oldest first.
  private removedPlayers = new Map<string, Map<string, RemovedPlayer>>();

  // Constants
  private readonly MAX_REMOVED_PER_LOBBY = 50;
  // Hard ceiling on concurrent lobbies. Bounds memory against create_lobby
  // flooding (no per-socket rate limit exists on the WS layer yet — H-6).
  // Override via MAX_LOBBIES env for larger deployments. (Security: H-5)
  private readonly MAX_LOBBIES = Number(process.env.MAX_LOBBIES) || 500;
  // A lobby with no client event (not even a heartbeat) for this long has no
  // connected clients and is reaped to bound memory. Connected clients
  // heartbeat every ~25s, so active lobbies never hit this. (Security: H-5)
  private readonly LOBBY_IDLE_TTL = 30 * 60 * 1000; // 30 minutes
  private readonly DISCONNECT_GRACE_PERIOD = 10 * 60 * 1000; // 10 minutes
  // How long a recurring room must be empty before somebody may start it afresh.
  // Long enough that a dropped connection or a locked phone costs nobody their room.
  private readonly EMPTY_ROOM_HOLD = 2 * 60 * 1000;
  // Written into each token's `expiresAt` for clients that read it. The server
  // does NOT reject a token on it: a token is good while its player is still in
  // the lobby, and DISCONNECT_GRACE_PERIOD bounds it once they disconnect.
  // Rejecting by issue time locked out anyone who reloaded in a lobby more than
  // 10 minutes old (UAT bug #10): their token came at join and was never renewed.
  private readonly TOKEN_EXPIRY_TIME = 10 * 60 * 1000; // 10 minutes
  // Hard ceiling on a token's age, so a leaked token can't outlive any real
  // session. Every reconnect issues a fresh token, so only a player who hasn't
  // reloaded for this long is affected.
  private readonly TOKEN_MAX_AGE = 12 * 60 * 60 * 1000; // 12 hours
  private readonly TOKEN_SECRET: string;

  // Dependencies
  private readonly eventBus: ScopedEventBus;
  private readonly getUserId?: (playerId: string) => number | undefined;

  constructor(deps: SessionManagerDeps) {
    this.eventBus = deps.eventBus;
    this.getUserId = deps.getUserId;

    // Initialize token secret from environment or generate random fallback
    this.TOKEN_SECRET =
      process.env.SESSION_SECRET || randomBytes(32).toString('hex');

    if (!process.env.SESSION_SECRET) {
      gameLogger.warn(
        'SESSION_SECRET not set in environment. Using random secret (not suitable for production with multiple instances).'
      );
    }
  }

  /**
   * Creates a new lobby with the host player
   */
  createLobby(
    hostName: string,
    lobbyName: string,
    options?: CreateLobbyOptions
  ): Lobby {
    // Reject when at capacity so a flood of create_lobby calls cannot exhaust
    // server memory. The create_lobby handler catches SessionError and relays
    // a game_error to the client. (Security: H-5)
    if (this.lobbies.size >= this.MAX_LOBBIES) {
      gameLogger.warn(
        { lobbyCount: this.lobbies.size, max: this.MAX_LOBBIES },
        'Lobby capacity reached; rejecting create_lobby'
      );
      throw new SessionError('LOBBY_CAPACITY_REACHED', 'Server is at capacity. Please try again shortly.');
    }

    // Generate lobby ID
    // In capitals: that is how every page looks a lobby up.
    const lobbyId =
      options?.customLobbyId?.toUpperCase() ||
      generateSecureLobbyCode();
    const open = this.lobbies.get(lobbyId);
    if (open) {
      const heldSince = Date.now() - this.EMPTY_ROOM_HOLD;
      const abandoned = open.isRecurringRoom && open.players.every((p) => {
        const gone = this.disconnectedPlayers.get(p.id);
        return gone !== undefined && gone.disconnectedAt <= heldSince;
      });
      if (!abandoned) {
        // Creating it again would replace the lobby under the people in it. A lobby
        // with a random code is never replaced, whatever room name is asked for.
        throw new SessionError('ROOM_ALREADY_OPEN', 'This room is already open. Choose "Join Existing" to enter it.');
      }
      // Everybody has been gone for a while, so the meeting is over: start afresh
      // instead of keeping the room shut until their grace periods are over.
      for (const { id } of [...open.players]) {
        this.removePlayer(id);
      }
    }

    // Create host player
    const hostId = generateSecureId();
    const hostPlayer: Player = {
      id: hostId,
      name: hostName,
      avatar: 'warrior',
      avatarClass: 'warrior',
      team: 'spectators',
      isHost: true,
      hasSubmittedScore: false,
      level: 1,
      // avatar_selection -> lobby UX gate. Host sees AvatarSelection screen on
      // create_lobby and flips this true via select_avatar.
      hasSelectedAvatar: false,
    };

    // Initialize lobby
    const lobby: Lobby = {
      id: lobbyId,
      ...(options?.customLobbyId && { isRecurringRoom: true }),
      name: lobbyName,
      hostId: hostId,
      coHostIds: [],
      offlinePlayerIds: [],
      players: [hostPlayer],
      teams: {
        developers: [],
        qa: [],
        spectators: [hostPlayer],
      },
      tickets: [],
      completedTickets: [],
      gamePhase: 'lobby',
      gameMode: options?.gameMode ?? DEFAULT_GAME_MODE,
      playerCombatStates: {
        [hostId]: {
          maxHp: 100,
          hp: 100,
          isDowned: false,
        },
      },
      playerPositions: {
        [hostId]: {
          x: Math.random() * 80 + 10,
          y: 80,
        },
      },
      teamCompetition: {
        developers: {
          totalStoryPoints: 0,
          ticketsCompleted: 0,
          averageEstimationTime: 0,
          consensusRate: 0,
          accuracyScore: 0,
          participationRate: 0,
          achievements: [],
          currentStreak: 0,
          bestStreak: 0,
        },
        qa: {
          totalStoryPoints: 0,
          ticketsCompleted: 0,
          averageEstimationTime: 0,
          consensusRate: 0,
          accuracyScore: 0,
          participationRate: 0,
          achievements: [],
          currentStreak: 0,
          bestStreak: 0,
        },
        currentRound: 1,
        winnerHistory: [],
        seasonStart: new Date().toISOString(),
      },
      timerSettings: options?.timerSettings,
      jiraSettings: options?.jiraSettings,
      estimationSettings: options?.estimationSettings,
    };

    // Store in state Maps
    this.lobbies.set(lobbyId, lobby);
    this.playerToLobby.set(hostId, lobbyId);
    this.playerActivity.set(hostId, Date.now());
    this.lobbyActivity.set(lobbyId, Date.now());

    // Emit domain event. team + avatar must be included so other clients'
    // incremental session:player_joined handler can place this player on the
    // right Battle Teams panel — without them, the player is added to the
    // local lobby with team=undefined and never appears in any team group
    // (host's view bug 2026-05-08, post-Phase 42-02b).
    this.eventBus.emit('session:player_joined', {
      lobbyId,
      playerId: hostId,
      playerName: hostName,
      team: hostPlayer.team,
      avatar: hostPlayer.avatar,
      seatIndex: hostPlayer.seatIndex,
    });

    return lobby;
  }

  /**
   * Adds a player to an existing lobby
   */
  joinLobby(
    lobbyId: string,
    playerName: string,
    requestingPlayerId?: string,
    userId?: number
  ): { lobby: Lobby; player: Player } {
    const lobby = this.lobbies.get(lobbyId);
    if (!lobby) {
      throw new LobbyNotFoundError(lobbyId);
    }

    // Phase 41 defense: a duplicate join_lobby from a socket that already owns
    // a connected record here (e.g. GamePage auto-join racing a just-created
    // lobby) gets that record back instead of minting a phantom player.
    // Matched by identity first (Review WR-02): a joiner whose name collided
    // is stored as "Name (2)", so a name match would miss its own record.
    if (requestingPlayerId) {
      const own = lobby.players.find(
        (p) => p.id === requestingPlayerId && !this.disconnectedPlayers.has(p.id)
      );
      if (own) {
        gameLogger.info(
          { lobbyId, playerName, playerId: own.id },
          'join_lobby called for already-present connected player; returning existing'
        );
        return { lobby, player: own };
      }
    }

    // D-19: a connected same-name record belongs to someone else (the owning
    // socket was matched above), so the joiner gets a suffixed name.
    const existingConnected = lobby.players.find(
      (p) => p.name === playerName && !this.disconnectedPlayers.has(p.id)
    );
    if (existingConnected) {
      gameLogger.warn(
        { lobbyId, playerName, reason: 'same_name_without_token' },
        'join_lobby name already in use; created new player'
      );
    }

    // A disconnected same-name record whose grace window has expired (the
    // sweeper has not removed it yet) is replaced, and its avatar and team
    // carry over. Inside the grace window the record is left alone and the
    // name counts as taken (Review WR-03): evicting it would revoke the
    // player's reconnect token and hand their avatar and team to whoever
    // typed the name. Host and co-host records are never removed here (D-19):
    // they are reclaimed only through the reconnect token.
    const now = Date.now();
    const isRoleHolder = (p: Player) =>
      p.id === lobby.hostId || (lobby.coHostIds ?? []).includes(p.id);
    const graceExpired = (p: Player) => {
      const entry = this.disconnectedPlayers.get(p.id);
      return !!entry && entry.graceExpiresAt < now;
    };
    const stalePlayersToRemove = lobby.players.filter(
      (p) => p.name === playerName && !isRoleHolder(p) && graceExpired(p)
    );
    const protectedSameName = lobby.players.some(
      (p) =>
        p.name === playerName &&
        this.disconnectedPlayers.has(p.id) &&
        (isRoleHolder(p) || !graceExpired(p))
    );
    if (protectedSameName) {
      gameLogger.warn(
        { lobbyId, playerName, reason: 'same_name_without_token' },
        'join_lobby name already in use; created new player'
      );
    }

    // Preserve avatar and team from stale player if exists
    let preservedAvatar: AvatarClass | undefined;
    let preservedTeam: TeamType | undefined;
    let preservedSeat: number | undefined;
    let preservedSeatTeam: TeamType | undefined;
    for (const stalePlayer of stalePlayersToRemove) {
      gameLogger.info({ playerName: stalePlayer.name, playerId: stalePlayer.id }, 'Removing stale disconnected player before rejoin');
      // Preserve avatar and team selection from the old player
      if (stalePlayer.avatarClass && stalePlayer.avatarClass !== 'warrior') {
        preservedAvatar = stalePlayer.avatarClass;
        gameLogger.debug({ preservedAvatar }, 'Preserving avatar');
      }
      if (stalePlayer.team) {
        preservedTeam = stalePlayer.team;
        gameLogger.debug({ preservedTeam }, 'Preserving team');
      }
      preservedSeat = stalePlayer.seatIndex;
      preservedSeatTeam = stalePlayer.team;
      // Clean up the old player
      this.disconnectedPlayers.delete(stalePlayer.id);
      // Remove any reconnect tokens for this player
      for (const [tokenString, token] of this.reconnectTokens.entries()) {
        if (token.playerId === stalePlayer.id) {
          this.reconnectTokens.delete(tokenString);
        }
      }
      // Remove from lobby
      this.removePlayer(stalePlayer.id);
    }

    // Re-fetch lobby in case it was modified by removePlayer
    const updatedLobby = this.lobbies.get(lobbyId);
    if (!updatedLobby) {
      throw new LobbyNotFoundError(lobbyId);
    }

    // Phase 64 D-05: a player the host removed gets hero, team and seat back.
    const removed =
      stalePlayersToRemove.length === 0
        ? this.claimRemovedPlayer(lobbyId, playerName, userId)
        : undefined;
    if (removed) {
      preservedAvatar = removed.avatarClass;
      preservedTeam = removed.team;
      preservedSeat = removed.seatIndex;
      preservedSeatTeam = removed.team;
    }

    // Check if there's an active host (not disconnected)
    const currentHost = updatedLobby.players.find(p => p.id === updatedLobby.hostId);
    // A host in the grace window keeps the role (D-19).
    const noActiveHost = !currentHost;
    const displayName = this.uniqueDisplayName(updatedLobby, playerName);

    // Create new player - make them host if no active host exists
    // Use preserved avatar/team from stale player if available
    const playerId = generateSecureId();
    const player: Player = {
      id: playerId,
      name: displayName,
      avatar: preservedAvatar || 'warrior',
      avatarClass: preservedAvatar || 'warrior',
      team: preservedTeam || 'developers',
      isHost: noActiveHost,
      hasSubmittedScore: false,
      level: 1,
      // Preserve avatar-selection state across stale-player rejoins: if we
      // restored a non-default avatar from the disconnected player, the user
      // already made their choice and should skip the AvatarSelection screen.
      // Fresh joiners (no preservedAvatar) start with the gate closed.
      // A removed player's flag is kept as it was, so a chosen warrior counts.
      hasSelectedAvatar: removed ? removed.hasSelectedAvatar : preservedAvatar !== undefined,
    };

    // Only reachable when no host record exists at all (D-19)
    if (noActiveHost) {
      updatedLobby.hostId = playerId;
    }

    // Add to lobby
    updatedLobby.players.push(player);

    // D-02/D-35: server-assigned seat. A stale same-name rejoin on the same
    // team asks for its old seat back (used only if still free).
    this.assignSeat(
      updatedLobby,
      player,
      preservedSeatTeam === player.team ? preservedSeat : undefined
    );

    // Initialize combat state and position
    updatedLobby.playerCombatStates[playerId] = {
      maxHp: 100,
      hp: 100,
      isDowned: false,
    };

    updatedLobby.playerPositions[playerId] = {
      x: Math.random() * 80 + 10,
      y: 80,
    };

    // Update team assignments
    this.updateTeamAssignments(updatedLobby);

    // Store player -> lobby mapping
    this.playerToLobby.set(playerId, lobbyId);
    this.playerActivity.set(playerId, Date.now());

    // Emit domain event. team + avatar must be included so the host's
    // incremental session:player_joined handler can place this new player
    // on the right Battle Teams panel — see comment above for the bug
    // this prevents.
    this.eventBus.emit('session:player_joined', {
      lobbyId,
      playerId,
      playerName: displayName,
      team: player.team,
      avatar: player.avatar,
      seatIndex: player.seatIndex,
    });

    return { lobby: updatedLobby, player };
  }

  /** name, else 'name (2)', 'name (3)'...; base truncated to fit the 50-char limit. */
  private uniqueDisplayName(lobby: Lobby, name: string): string {
    const taken = new Set(lobby.players.map((p) => p.name));
    if (!taken.has(name)) return name;
    for (let n = 2; ; n++) {
      const candidate = numberedName(name, n);
      if (!taken.has(candidate)) return candidate;
    }
  }

  /**
   * Retrieves a lobby by ID, or null if not found
   */
  getLobby(lobbyId: string): Lobby | null {
    return this.lobbies.get(lobbyId) || null;
  }

  /**
   * Number of active lobbies (Phase 45-05B: typed accessor for the periodic
   * connection-stats log; replaces a `(sessionManager as any).lobbies.size`
   * cast in server/websocket.ts).
   */
  getLobbyCount(): number {
    return this.lobbies.size;
  }

  /** All live lobbies, read-only use (the 5s metrics tick in websocket.ts). */
  getLobbies(): IterableIterator<Lobby> {
    return this.lobbies.values();
  }

  /**
   * Records that a lobby received client activity (called from the socket
   * gateway on every validated event). Keeps the idle-lobby reaper from
   * reaping lobbies that still have connected clients. (Security: H-5)
   */
  recordLobbyActivity(lobbyId: string): void {
    if (this.lobbies.has(lobbyId)) {
      this.lobbyActivity.set(lobbyId, Date.now());
    }
  }

  /**
   * Reaps lobbies that have received no client event (not even a heartbeat)
   * for LOBBY_IDLE_TTL — i.e. abandoned/orphaned lobbies with no connected
   * clients. Returns the reaped lobby IDs. Bounds memory together with the
   * MAX_LOBBIES cap. (Security: H-5)
   */
  reapIdleLobbies(now: number = Date.now()): string[] {
    const reaped: string[] = [];
    // Snapshot ids: removePlayer mutates this.lobbies during the sweep.
    for (const lobbyId of [...this.lobbies.keys()]) {
      const last = this.lobbyActivity.get(lobbyId) ?? 0;
      if (now - last <= this.LOBBY_IDLE_TTL) continue;

      const lobby = this.lobbies.get(lobbyId);
      if (!lobby) continue;

      // Remove every player; the final removal empties the lobby and triggers
      // the existing destroy path (lobby_destroyed + event-scope cleanup).
      for (const playerId of lobby.players.map((p) => p.id)) {
        this.removePlayer(playerId);
      }
      // Belt-and-suspenders: ensure the lobby and its activity entry are gone
      // even if it had zero players when reaped.
      this.removedPlayers.delete(lobbyId);
      if (this.lobbies.delete(lobbyId)) {
        this.eventBus.emit('session:lobby_destroyed', { lobbyId });
        this.eventBus.cleanupScope(lobbyId);
      }
      this.lobbyActivity.delete(lobbyId);
      reaped.push(lobbyId);
    }

    if (reaped.length > 0) {
      gameLogger.info({ count: reaped.length, lobbyIds: reaped }, 'Reaped idle lobbies');
    }
    return reaped;
  }

  /**
   * Gets the lobby a player is currently in
   */
  getPlayerLobby(playerId: string): Lobby | null {
    const lobbyId = this.playerToLobby.get(playerId);
    if (!lobbyId) {
      return null;
    }
    return this.getLobby(lobbyId);
  }

  /**
   * Removes a player from their lobby
   * Returns the updated lobby, or null if lobby was destroyed
   *
   * `removedName` is passed only when a host or co-host removed the player, and
   * goes out with session:player_left.
   */
  removePlayer(playerId: string, removedName?: string): Lobby | null {
    const lobbyId = this.playerToLobby.get(playerId);
    if (!lobbyId) {
      return null;
    }

    const lobby = this.lobbies.get(lobbyId);
    if (!lobby) {
      return null;
    }

    // Remove player from lobby
    const playerIndex = lobby.players.findIndex((p) => p.id === playerId);
    if (playerIndex === -1) {
      return null;
    }

    lobby.players.splice(playerIndex, 1);

    // Clean up state
    delete lobby.playerCombatStates[playerId];
    delete lobby.playerPositions[playerId];
    this.playerToLobby.delete(playerId);
    this.playerActivity.delete(playerId);
    this.disconnectedPlayers.delete(playerId);
    this.revokeReconnectTokens(playerId);

    // Emit player_left event
    this.eventBus.emit('session:player_left', {
      lobbyId,
      playerId,
      ...(removedName !== undefined && { removedName }),
    });

    // Check if lobby is empty
    if (lobby.players.length === 0) {
      this.lobbies.delete(lobbyId);
      this.lobbyActivity.delete(lobbyId);
      this.removedPlayers.delete(lobbyId);
      this.eventBus.emit('session:lobby_destroyed', {
        lobbyId,
      });
      this.eventBus.cleanupScope(lobbyId);
      return null;
    }

    // Departed players leave the co-host and offline lists (T-55.1-14-03)
    this.dropFromCoHosts(lobby, playerId);
    this.dropFromOffline(lobby, playerId);

    // Check if host left - transfer to a connected co-host, else next player
    if (lobby.hostId === playerId) {
      const newHost =
        this.pickSuccessor(lobby, playerId, (candidates) => candidates[0]) ??
        lobby.players[0];
      const oldHostId = lobby.hostId;
      lobby.hostId = newHost.id;
      newHost.isHost = true;
      this.dropFromCoHosts(lobby, newHost.id);

      this.eventBus.emit('session:host_changed', {
        lobbyId,
        oldHostId,
        newHostId: newHost.id,
        newHostName: newHost.name,
      });

      // The toast ('X is now the host') listens for host_transferred, which
      // used to fire only on grace expiry. An explicit leave needs it too.
      this.eventBus.emit('session:host_transferred', {
        lobbyId,
        oldHostId,
        newHostId: newHost.id,
        newHostName: newHost.name,
        reason: 'Host left',
      });
    }

    // Update team assignments
    this.updateTeamAssignments(lobby);

    return lobby;
  }

  /**
   * Phase 64: a host or co-host removes an offline player at once (D-01 to D-04).
   * 'gone' means the target is not in this lobby any more. Synchronous on
   * purpose: nothing can reconnect between the checks and the removal.
   */
  removeOfflinePlayer(lobbyId: string, actorId: string, targetId: string): 'removed' | 'gone' {
    const lobby = this.requireActorLobby(lobbyId, actorId);
    if (!canPerform(lobby, actorId, 'remove_offline_player')) {
      throw new PlayerNotHostError(actorId);
    }
    const target = lobby.players.find((p) => p.id === targetId);
    if (!target) return 'gone';
    if (targetId === lobby.hostId) {
      throw new SessionError('TARGET_IS_HOST', 'The host cannot be removed');
    }
    if (targetId === actorId) {
      throw new SessionError('CANNOT_REMOVE_SELF', 'You cannot remove yourself');
    }
    if (!canRemovePlayer(lobby, actorId, targetId)) {
      throw new SessionError('TARGET_IS_CO_HOST', 'Only the host can remove a co-host');
    }
    if (!removalAllowedNow(lobby)) {
      throw new SessionError('WRONG_PHASE', 'Players cannot be removed during the fight');
    }
    // Not isPlayerDisconnected: that is false for an expired entry not yet swept.
    if (!this.disconnectedPlayers.has(targetId)) {
      throw new SessionError('TARGET_ONLINE', 'Target is online');
    }
    this.rememberRemovedPlayer(lobby.id, target);
    this.removePlayer(targetId, target.name);
    return 'removed';
  }

  private rememberRemovedPlayer(lobbyId: string, player: Player): void {
    let records = this.removedPlayers.get(lobbyId);
    if (!records) {
      records = new Map();
      this.removedPlayers.set(lobbyId, records);
    }
    records.set(player.id, {
      name: player.name,
      avatarClass: player.avatarClass ?? player.avatar,
      team: player.team,
      seatIndex: player.seatIndex,
      hasSelectedAvatar: player.hasSelectedAvatar ?? false,
      userId: this.getUserId?.(player.id),
      claimed: false,
    });
    if (records.size > this.MAX_REMOVED_PER_LOBBY) {
      const oldest = records.keys().next().value;
      if (oldest !== undefined) records.delete(oldest);
    }
  }

  /**
   * The record a joiner gets back, marked as used. It has to carry the requested
   * name, or a numbered version of it, and not belong to another account. The
   * same account wins, then the exact name, then the newest removal.
   */
  private claimRemovedPlayer(
    lobbyId: string,
    playerName: string,
    userId?: number
  ): RemovedPlayer | undefined {
    const rank = (r: RemovedPlayer) =>
      (userId !== undefined && r.userId === userId ? 2 : 0) + (r.name === playerName ? 1 : 0);
    const [best] = [...(this.removedPlayers.get(lobbyId)?.values() ?? [])]
      .filter(
        (r) =>
          !r.claimed &&
          (r.name === playerName || isNumberedVersionOf(r.name, playerName)) &&
          (r.userId === undefined || userId === undefined || r.userId === userId)
      )
      .reverse() // newest first; the sort keeps that order among equals
      .sort((a, b) => rank(b) - rank(a));
    if (best) best.claimed = true;
    return best;
  }

  /**
   * Records player activity timestamp for host transfer logic
   */
  recordPlayerActivity(playerId: string): void {
    this.playerActivity.set(playerId, Date.now());
  }

  /**
   * Promotes a new host using activity-based selection
   * Selects most recently active connected player (excluding old host)
   * Returns new host info or null if no eligible players
   */
  promoteNewHost(
    lobbyId: string,
    oldHostId: string
  ): { newHostId: string; newHostName: string } | null {
    const lobby = this.lobbies.get(lobbyId);
    if (!lobby) return null;

    // Get connected players excluding old host
    const connectedPlayers = lobby.players.filter(
      (p) => p.id !== oldHostId && !this.disconnectedPlayers.has(p.id)
    );

    if (connectedPlayers.length === 0) return null;

    // Prefer a connected co-host; otherwise most recent activity (descending)
    const newHost = this.pickSuccessor(lobby, oldHostId, (candidates) =>
      [...candidates].sort((a, b) => {
        const aActivity = this.playerActivity.get(a.id) ?? 0;
        const bActivity = this.playerActivity.get(b.id) ?? 0;
        return bActivity - aActivity;
      })[0]
    );
    if (!newHost) return null;

    // Update flags
    const oldHost = lobby.players.find((p) => p.id === oldHostId);
    if (oldHost) oldHost.isHost = false;
    newHost.isHost = true;
    lobby.hostId = newHost.id;
    this.dropFromCoHosts(lobby, newHost.id);

    // Emit event
    this.eventBus.emit('session:host_changed', {
      lobbyId,
      oldHostId,
      newHostId: newHost.id,
      newHostName: newHost.name,
    });

    return { newHostId: newHost.id, newHostName: newHost.name };
  }

  /**
   * Shared team move: sets the team, refreshes team assignments and emits
   * session:team_changed when the team actually changed (D-22).
   */
  /**
   * D-02 / D-35: give a voter the lowest seat index not used by another player
   * on the same team (or `preferred` when it is a free non-negative integer).
   * Spectators get no seat. "Used" is derived from lobby.players, so a seat
   * freed by leaving or switching team is reused automatically. Never derived
   * from list order, so seats do not shift when others join or leave.
   */
  private assignSeat(lobby: Lobby, player: Player, preferred?: number): void {
    if (player.team === 'spectators') {
      player.seatIndex = undefined;
      return;
    }
    const used = new Set<number>();
    for (const other of lobby.players) {
      if (other.id !== player.id && other.team === player.team && other.seatIndex !== undefined) {
        used.add(other.seatIndex);
      }
    }
    if (preferred !== undefined && Number.isInteger(preferred) && preferred >= 0 && !used.has(preferred)) {
      player.seatIndex = preferred;
      return;
    }
    let seat = 0;
    while (used.has(seat)) seat++;
    player.seatIndex = seat;
  }

  private applyTeamChange(lobby: Lobby, player: Player, team: TeamType): void {
    const oldTeam = player.team;
    player.team = team;
    if (oldTeam !== team) {
      this.assignSeat(lobby, player);
    }
    this.updateTeamAssignments(lobby);
    if (oldTeam !== team) {
      this.eventBus.emit('session:team_changed', {
        lobbyId: lobby.id,
        playerId: player.id,
        oldTeam,
        newTeam: team,
        seatIndex: player.seatIndex,
      });
    }
  }

  /**
   * True while the player has a running disconnect grace period (D-24).
   */
  isPlayerDisconnected(playerId: string): boolean {
    const entry = this.disconnectedPlayers.get(playerId);
    if (!entry) return false;
    return entry.graceExpiresAt > Date.now();
  }

  /**
   * Updates a player's team and refreshes team assignments
   */
  private updatePlayerTeam(playerId: string, team: TeamType): Lobby {
    const lobby = this.getPlayerLobby(playerId);
    if (!lobby) {
      throw new PlayerNotFoundError(playerId);
    }

    const player = lobby.players.find((p) => p.id === playerId);
    if (!player) {
      throw new PlayerNotFoundError(playerId);
    }

    this.applyTeamChange(lobby, player, team);

    return lobby;
  }

  /**
   * Changes a player's own team (self-service)
   */
  changeOwnTeam(playerId: string, team: TeamType): Lobby {
    return this.updatePlayerTeam(playerId, team);
  }

  /**
   * Assigns a target player to a team (requires host privileges)
   */
  assignTeam(
    assignerId: string,
    targetPlayerId: string,
    team: TeamType
  ): Lobby {
    const lobby = this.getPlayerLobby(assignerId);
    if (!lobby) {
      throw new PlayerNotFoundError(assignerId);
    }

    const assigner = lobby.players.find((p) => p.id === assignerId);
    if (!assigner) {
      throw new PlayerNotFoundError(assignerId);
    }

    // Check host privileges (host or co-host)
    if (!canPerform(lobby, assignerId, 'manage_teams')) {
      throw new PlayerNotHostError(assignerId);
    }

    // Find target player
    const targetPlayer = lobby.players.find((p) => p.id === targetPlayerId);
    if (!targetPlayer) {
      throw new PlayerNotFoundError(targetPlayerId);
    }

    this.applyTeamChange(lobby, targetPlayer, team);

    return lobby;
  }

  /**
   * Manually transfers host privileges (host can transfer to any player)
   */
  manualHostTransfer(
    currentHostId: string,
    newHostId: string
  ): Lobby {
    const lobby = this.getPlayerLobby(currentHostId);
    if (!lobby) {
      throw new PlayerNotFoundError(currentHostId);
    }

    const currentHost = lobby.players.find((p) => p.id === currentHostId);
    if (!currentHost) {
      throw new PlayerNotFoundError(currentHostId);
    }

    // Validate current host is actually host
    if (!canPerform(lobby, currentHostId, 'transfer_host')) {
      throw new PlayerNotHostError(currentHostId);
    }

    // Find new host player
    const newHost = lobby.players.find((p) => p.id === newHostId);
    if (!newHost) {
      throw new PlayerNotFoundError(newHostId);
    }

    // Update host flags
    currentHost.isHost = false;
    newHost.isHost = true;
    lobby.hostId = newHost.id;
    this.dropFromCoHosts(lobby, newHost.id);

    // Emit event
    this.eventBus.emit('session:host_changed', {
      lobbyId: lobby.id,
      oldHostId: currentHostId,
      newHostId: newHost.id,
      newHostName: newHost.name,
    });

    return lobby;
  }

  /**
   * D-15: host hands the host role to any connected player in the lobby
   * (spectators included). The old host becomes an ordinary player.
   */
  transferHost(
    lobbyId: string,
    actorId: string,
    targetId: string
  ): { lobby: Lobby; newHostName: string } {
    const lobby = this.requireActorLobby(lobbyId, actorId);
    if (!canPerform(lobby, actorId, 'transfer_host')) {
      throw new PlayerNotHostError(actorId);
    }
    if (targetId === actorId) {
      throw new SessionError('ALREADY_HOST', 'Already the host');
    }
    const target = this.requireTarget(lobby, targetId);
    if (this.disconnectedPlayers.has(targetId)) {
      throw new SessionError('TARGET_OFFLINE', 'Target is offline');
    }
    const oldHost = lobby.players.find((p) => p.id === actorId);
    if (oldHost) oldHost.isHost = false;
    target.isHost = true;
    lobby.hostId = target.id;
    this.dropFromCoHosts(lobby, target.id);

    this.eventBus.emit('session:host_changed', {
      lobbyId: lobby.id,
      oldHostId: actorId,
      newHostId: target.id,
      newHostName: target.name,
    });
    this.eventBus.emit('session:host_transferred', {
      lobbyId: lobby.id,
      oldHostId: actorId,
      newHostId: target.id,
      newHostName: target.name,
      reason: 'Host handed off',
    });
    return { lobby, newHostName: target.name };
  }

  /** D-16: host appoints a co-host. Idempotent. */
  addCoHost(lobbyId: string, actorId: string, targetId: string): Lobby {
    const lobby = this.requireActorLobby(lobbyId, actorId);
    if (!canPerform(lobby, actorId, 'manage_co_hosts')) {
      throw new PlayerNotHostError(actorId);
    }
    this.requireTarget(lobby, targetId);
    if (targetId === lobby.hostId) {
      throw new SessionError('HOST_CANNOT_BE_CO_HOST', 'The host cannot be a co-host');
    }
    if (this.disconnectedPlayers.has(targetId)) {
      throw new SessionError('TARGET_OFFLINE', 'Target is offline');
    }
    const ids = lobby.coHostIds ?? (lobby.coHostIds = []);
    if (ids.includes(targetId)) return lobby;
    ids.push(targetId);
    this.emitCoHostsChanged(lobby, targetId, true);
    return lobby;
  }

  /** D-16: host removes a co-host. Idempotent; offline targets allowed. */
  removeCoHost(lobbyId: string, actorId: string, targetId: string): Lobby {
    const lobby = this.requireActorLobby(lobbyId, actorId);
    if (!canPerform(lobby, actorId, 'manage_co_hosts')) {
      throw new PlayerNotHostError(actorId);
    }
    this.dropFromCoHosts(lobby, targetId);
    return lobby;
  }

  private requireActorLobby(lobbyId: string, actorId: string): Lobby {
    const lobby = this.lobbies.get(lobbyId);
    if (!lobby) throw new LobbyNotFoundError(lobbyId);
    if (!lobby.players.some((p) => p.id === actorId)) {
      throw new PlayerNotFoundError(actorId);
    }
    return lobby;
  }

  private requireTarget(lobby: Lobby, targetId: string): Player {
    const target = lobby.players.find((p) => p.id === targetId);
    if (!target) throw new PlayerNotFoundError(targetId);
    return target;
  }

  private emitCoHostsChanged(lobby: Lobby, changedPlayerId: string, added: boolean): void {
    this.eventBus.emit('session:co_hosts_changed', {
      lobbyId: lobby.id,
      coHostIds: [...(lobby.coHostIds ?? [])],
      changedPlayerId,
      added,
    });
  }

  /** Removes a player from coHostIds, emitting co_hosts_changed if listed. */
  private dropFromCoHosts(lobby: Lobby, playerId: string): void {
    const ids = lobby.coHostIds;
    if (!ids || !ids.includes(playerId)) return;
    lobby.coHostIds = ids.filter((id) => id !== playerId);
    this.emitCoHostsChanged(lobby, playerId, false);
  }

  private dropFromOffline(lobby: Lobby, playerId: string): void {
    if (lobby.offlinePlayerIds?.includes(playerId)) {
      lobby.offlinePlayerIds = lobby.offlinePlayerIds.filter((id) => id !== playerId);
    }
  }

  /**
   * D-18: successor is the earliest connected co-host (coHostIds order);
   * otherwise the caller's fallback rule picks among connected candidates.
   */
  private pickSuccessor(
    lobby: Lobby,
    leavingId: string,
    fallback: (candidates: Player[]) => Player | undefined
  ): Player | null {
    const candidates = lobby.players.filter(
      (p) => p.id !== leavingId && !this.disconnectedPlayers.has(p.id)
    );
    for (const id of lobby.coHostIds ?? []) {
      const coHost = candidates.find((p) => p.id === id);
      if (coHost) return coHost;
    }
    return fallback(candidates) ?? null;
  }

  /**
   * Updates timer settings for a lobby (host only).
   * Note: session:settings_updated is emitted by the websocket.ts handler (not here)
   * to match the Phase 42-02b fine-grained-event pattern.
   */
  updateTimerSettings(playerId: string, timerSettings: TimerSettings): Lobby {
    const lobby = this.getPlayerLobby(playerId);
    if (!lobby) throw new PlayerNotFoundError(playerId);
    if (!canPerform(lobby, playerId, 'lobby_settings')) throw new PlayerNotHostError(playerId);
    lobby.timerSettings = timerSettings;
    return lobby;
  }

  /**
   * Updates Jira settings for a lobby (host only).
   * Note: session:settings_updated is emitted by the websocket.ts handler (not here).
   */
  updateJiraSettings(playerId: string, jiraSettings: JiraSettings): Lobby {
    const lobby = this.getPlayerLobby(playerId);
    if (!lobby) throw new PlayerNotFoundError(playerId);
    if (!canPerform(lobby, playerId, 'lobby_settings')) throw new PlayerNotHostError(playerId);
    lobby.jiraSettings = jiraSettings;
    return lobby;
  }

  /**
   * Updates estimation settings for a lobby (host only).
   * Note: session:settings_updated is emitted by the websocket.ts handler (not here).
   */
  updateEstimationSettings(
    playerId: string,
    estimationSettings: EstimationSettings
  ): Lobby {
    const lobby = this.getPlayerLobby(playerId);
    if (!lobby) throw new PlayerNotFoundError(playerId);
    if (!canPerform(lobby, playerId, 'lobby_settings')) throw new PlayerNotHostError(playerId);
    // WR-03 / T-57-47: auto-reveal is a round-level rule, so it only changes in the lobby.
    if (
      lobby.gamePhase !== 'lobby' &&
      (estimationSettings.autoReveal ?? false) !== (lobby.estimationSettings?.autoReveal ?? false)
    ) {
      throw new SessionError('ESTIMATION_SETTINGS_LOCKED', 'Auto-reveal can only be changed in the lobby.');
    }
    lobby.estimationSettings = estimationSettings;
    return lobby;
  }

  /**
   * D-14/D-23: host or co-host, lobby phase only. Broadcasts are emitted by the
   * socket handler, not here. A real switch clears every Ready flag (D-16).
   */
  updateGameMode(
    playerId: string,
    gameMode: GameMode
  ): { lobby: Lobby; changed: boolean; clearedReadyIds: string[] } {
    const lobby = this.getPlayerLobby(playerId);
    if (!lobby) throw new PlayerNotFoundError(playerId);
    if (!canPerform(lobby, playerId, 'lobby_settings')) throw new PlayerNotHostError(playerId);
    if (lobby.gamePhase !== 'lobby') {
      throw new SessionError('GAME_MODE_LOCKED', 'Mode can only be changed in the lobby.');
    }
    if ((lobby.gameMode ?? DEFAULT_GAME_MODE) === gameMode) {
      return { lobby, changed: false, clearedReadyIds: [] };
    }
    lobby.gameMode = gameMode;
    const clearedReadyIds: string[] = [];
    for (const p of lobby.players) {
      if (p.isReady) {
        clearedReadyIds.push(p.id);
        p.isReady = false;
      }
    }
    return { lobby, changed: true, clearedReadyIds };
  }

  /**
   * Updates team assignments based on current player team values
   */
  private updateTeamAssignments(lobby: Lobby): void {
    lobby.teams = {
      developers: lobby.players.filter((p) => p.team === 'developers'),
      qa: lobby.players.filter((p) => p.team === 'qa'),
      spectators: lobby.players.filter((p) => p.team === 'spectators'),
    };
  }

  /**
   * Generates a signed reconnect token for a player
   */
  generateReconnectToken(
    playerId: string,
    lobbyId: string,
    playerName: string
  ): string {
    const now = Date.now();
    const tokenData = {
      playerId,
      lobbyId,
      playerName,
      issuedAt: now,
      expiresAt: now + this.TOKEN_EXPIRY_TIME,
      // Two tokens minted for one player in the same millisecond would
      // otherwise be the same string, and revoking or deleting one would
      // take the other with it.
      nonce: randomBytes(8).toString('hex'),
    };

    // Create signature
    const tokenPayload = JSON.stringify(tokenData);
    const signature = createHmac('sha256', this.TOKEN_SECRET)
      .update(tokenPayload)
      .digest('hex');

    // Encode token
    const tokenString = Buffer.from(
      JSON.stringify({ ...tokenData, signature })
    ).toString('base64');

    // One live token per player: a new token revokes the player's older ones,
    // so a superseded token can't be replayed and the Map stays bounded.
    this.revokeReconnectTokens(playerId);

    // Store in reconnectTokens Map
    this.reconnectTokens.set(tokenString, {
      ...tokenData,
      signature,
    });

    return tokenString;
  }

  /** Removes every reconnect token issued to a player. */
  private revokeReconnectTokens(playerId: string): void {
    for (const [tokenString, token] of this.reconnectTokens.entries()) {
      if (token.playerId === playerId) {
        this.reconnectTokens.delete(tokenString);
      }
    }
  }

  /** The player's live reconnect token, if they have one. */
  private currentReconnectToken(playerId: string): string | null {
    for (const [tokenString, token] of this.reconnectTokens.entries()) {
      if (token.playerId === playerId) return tokenString;
    }
    return null;
  }

  /**
   * Validates a reconnect token and returns the token data if valid.
   *
   * Valid means issued by this server (signature) and still live (in the Map).
   * Tokens leave the Map when superseded, used, or when their player leaves the
   * lobby or outlasts the disconnect grace period, and none is accepted past
   * TOKEN_MAX_AGE. There is no 10-minute issue-time expiry: see TOKEN_EXPIRY_TIME.
   */
  validateReconnectToken(tokenString: string): ReconnectToken | null {
    // Check if token exists in Map
    const storedToken = this.reconnectTokens.get(tokenString);
    if (!storedToken) {
      return null;
    }

    if (!this.decodeSignedToken(tokenString)) {
      this.reconnectTokens.delete(tokenString);
      return null;
    }

    if (Date.now() - storedToken.issuedAt > this.TOKEN_MAX_AGE) {
      this.reconnectTokens.delete(tokenString);
      return null;
    }

    return storedToken;
  }

  /** The token's payload if this server signed it, live or not; null otherwise. */
  private decodeSignedToken(tokenString: string): ReconnectToken | null {
    try {
      const decoded = JSON.parse(Buffer.from(tokenString, 'base64').toString());
      const { signature, ...tokenData } = decoded;
      const expectedSignature = createHmac('sha256', this.TOKEN_SECRET)
        .update(JSON.stringify(tokenData))
        .digest('hex');
      return signature === expectedSignature ? decoded : null;
    } catch (_error) {
      return null;
    }
  }

  /**
   * Handles player disconnection, creating a DisconnectedPlayer record
   * and generating a reconnect token
   */
  handlePlayerDisconnect(playerId: string): {
    disconnectedPlayer: DisconnectedPlayer;
    reconnectToken: string;
    hostTransfer?: { newHostId: string; newHostName: string; oldHostId: string };
  } | null {
    const lobbyId = this.playerToLobby.get(playerId);
    if (!lobbyId) {
      return null;
    }

    const lobby = this.lobbies.get(lobbyId);
    if (!lobby) {
      return null;
    }

    const player = lobby.players.find((p) => p.id === playerId);
    if (!player) {
      return null;
    }

    // Create DisconnectedPlayer record
    const now = Date.now();
    const disconnectedPlayer: DisconnectedPlayer = {
      playerId,
      lobbyId,
      playerName: player.name,
      disconnectedAt: now,
      graceExpiresAt: now + this.DISCONNECT_GRACE_PERIOD,
      lastKnownPosition: lobby.playerPositions[playerId],
      lastKnownCombatState: lobby.playerCombatStates[playerId],
    };

    // Store in disconnectedPlayers Map
    this.disconnectedPlayers.set(playerId, disconnectedPlayer);

    // The client already holds this player's token (from join or its last
    // reconnect) and its socket is gone, so a new token could never reach it.
    // Minting one here would revoke the token the client is about to use.
    const reconnectToken =
      this.currentReconnectToken(playerId) ??
      this.generateReconnectToken(playerId, lobbyId, player.name);

    // Phase 41-02: Defer host transfer until grace expiry. Mark wasHost on the
    // DisconnectedPlayer record; if the host reconnects within the grace
    // window, attemptPlayerReconnect restores host. If grace expires,
    // processDisconnectedPlayers performs the actual transfer.
    const hostTransfer: { oldHostId: string; newHostId: string; newHostName: string } | undefined = undefined;
    if (lobby.hostId === playerId) {
      disconnectedPlayer.wasHost = true;
    }

    // Emit player_disconnected event
    this.eventBus.emit('session:player_disconnected', {
      lobbyId,
      playerId,
      disconnectedAt: now,
      graceExpiresAt: now + this.DISCONNECT_GRACE_PERIOD,
    });

    // Track offline state on the lobby so it survives full-state sync
    const offline = lobby.offlinePlayerIds ?? (lobby.offlinePlayerIds = []);
    if (!offline.includes(playerId)) offline.push(playerId);
    this.eventBus.emit('session:player_connection_changed', {
      lobbyId,
      playerId,
      connected: false,
    });

    return {
      disconnectedPlayer,
      reconnectToken,
      hostTransfer,
    };
  }

  /**
   * Attempts to reconnect a player using a reconnect token
   */
  attemptPlayerReconnect(
    tokenString: string
  ): import('../../shared/gameEvents').ReconnectResponse {
    // Validate token
    const token = this.validateReconnectToken(tokenString);
    if (!token) {
      // Leaving revokes a player's tokens, and the last player leaving destroys
      // the lobby. Keep telling that client the lobby is gone, not that its
      // session expired.
      const signed = this.decodeSignedToken(tokenString);
      if (signed && !this.lobbies.has(signed.lobbyId)) {
        return {
          result: 'lobby_closed',
          message: 'Lobby no longer exists',
        };
      }
      // Phase 64 D-06: only the holder of a signed token learns of a removal.
      if (signed && this.removedPlayers.get(signed.lobbyId)?.has(signed.playerId)) {
        return {
          result: 'removed',
          message: 'Removed while offline',
        };
      }
      return {
        result: 'invalid_token',
        message: 'Invalid or expired reconnection token',
      };
    }

    // Check lobby still exists
    const lobby = this.lobbies.get(token.lobbyId);
    if (!lobby) {
      return {
        result: 'lobby_closed',
        message: 'Lobby no longer exists',
      };
    }

    // Check disconnectedPlayer record exists and not expired
    const disconnectedPlayer = this.disconnectedPlayers.get(token.playerId);
    if (!disconnectedPlayer) {
      // Player was never disconnected — check if they're still in the lobby
      // This happens when the host creates a lobby and GamePage auto-reconnects
      // before any disconnect occurred (race between lobby_created and GamePage mount)
      const stillInLobby = lobby.players.find((p) => p.id === token.playerId);
      if (stillInLobby) {
        // Re-sync: generate new token and return success without restoring state
        const newReconnectToken = this.generateReconnectToken(
          token.playerId,
          token.lobbyId,
          token.playerName
        );
        this.reconnectTokens.delete(tokenString);
        this.recordPlayerActivity(token.playerId);
        return {
          result: 'success',
          lobbySync: {
            lobby,
            yourPlayer: stillInLobby,
            reconnectToken: newReconnectToken,
            stateChanges: {},
            pendingActions: {},
          },
        };
      }
      return {
        result: 'grace_expired',
        message: 'Reconnection grace period expired',
      };
    }

    if (disconnectedPlayer.graceExpiresAt < Date.now()) {
      // The record stays: the sweep removes the player and passes the host
      // role on, and it only finds players who still have one.
      this.reconnectTokens.delete(tokenString);
      return {
        result: 'grace_expired',
        message: 'Reconnection grace period expired',
      };
    }

    // Find player in lobby
    const player = lobby.players.find((p) => p.id === token.playerId);
    if (!player) {
      return {
        result: 'lobby_closed',
        message: 'Player no longer in lobby',
      };
    }

    // Restore lastKnownPosition. The combat record stays in the lobby during the
    // grace period and follows damage, revives and new tickets, so the saved copy
    // only fills a gap: putting it back would undo what happened meanwhile.
    if (disconnectedPlayer.lastKnownPosition) {
      lobby.playerPositions[token.playerId] =
        disconnectedPlayer.lastKnownPosition;
    }
    if (
      disconnectedPlayer.lastKnownCombatState &&
      !lobby.playerCombatStates[token.playerId]
    ) {
      lobby.playerCombatStates[token.playerId] =
        disconnectedPlayer.lastKnownCombatState;
    }

    // Phase 41-02: Restore host status if this player was host at disconnect
    // time. Defense in depth: if any external code path during the grace
    // window promoted another player, demote them so there is at most one host.
    if (disconnectedPlayer.wasHost) {
      for (const p of lobby.players) {
        if (p.id !== token.playerId && p.isHost) {
          p.isHost = false;
        }
      }
      player.isHost = true;
      lobby.hostId = token.playerId;
      this.eventBus.emit('session:host_changed', {
        lobbyId: token.lobbyId,
        oldHostId: token.playerId, // logically self-restoration
        newHostId: token.playerId,
        newHostName: player.name,
      });
      this.dropFromCoHosts(lobby, token.playerId);
    }

    // Generate new reconnect token
    const newReconnectToken = this.generateReconnectToken(
      token.playerId,
      token.lobbyId,
      token.playerName
    );

    // Clean up old token and disconnectedPlayer record
    this.reconnectTokens.delete(tokenString);
    this.disconnectedPlayers.delete(token.playerId);

    if (lobby.offlinePlayerIds?.includes(token.playerId)) {
      this.dropFromOffline(lobby, token.playerId);
      this.eventBus.emit('session:player_connection_changed', {
        lobbyId: token.lobbyId,
        playerId: token.playerId,
        connected: true,
      });
    }

    // Update player activity
    this.recordPlayerActivity(token.playerId);

    // Return success with LobbySync
    return {
      result: 'success',
      lobbySync: {
        lobby,
        yourPlayer: player,
        reconnectToken: newReconnectToken,
        stateChanges: {
          phaseChanged: true,
        },
      },
      message: 'Successfully reconnected',
    };
  }

  /**
   * Processes disconnected players, removing those whose grace period has expired.
   *
   * Phase 41-02: When a host whose grace period has expired had `wasHost: true`,
   * performs the deferred host transfer that used to live in
   * `handlePlayerDisconnect`. Returns an array of host-transfer events the
   * caller (websocket.ts) should broadcast as `host_transferred`.
   */
  processDisconnectedPlayers(): Array<{
    lobbyId: string;
    oldHostId: string;
    newHostId: string;
    newHostName: string;
  }> {
    const now = Date.now();
    const hostTransfers: Array<{
      lobbyId: string;
      oldHostId: string;
      newHostId: string;
      newHostName: string;
    }> = [];

    // Iterate disconnectedPlayers Map
    for (const [playerId, disconnectedPlayer] of this.disconnectedPlayers.entries()) {
      // Check if grace period expired
      if (disconnectedPlayer.graceExpiresAt < now) {
        // Phase 41-02: deferred host transfer. If this player was host AND the
        // lobby still exists with at least one connected player, transfer host
        // BEFORE we remove the disconnected player (so removePlayer's existing
        // host-on-leave path doesn't double-fire on a stale hostId).
        if (disconnectedPlayer.wasHost) {
          const lobby = this.lobbies.get(disconnectedPlayer.lobbyId);
          if (lobby && lobby.hostId === playerId) {
            const newHost = this.pickSuccessor(
              lobby,
              playerId,
              (candidates) => candidates[0]
            );
            if (newHost) {
              const oldHostId = lobby.hostId;
              lobby.hostId = newHost.id;
              newHost.isHost = true;
              this.dropFromCoHosts(lobby, newHost.id);

              hostTransfers.push({
                lobbyId: lobby.id,
                oldHostId,
                newHostId: newHost.id,
                newHostName: newHost.name,
              });

              this.eventBus.emit('session:host_changed', {
                lobbyId: lobby.id,
                oldHostId,
                newHostId: newHost.id,
                newHostName: newHost.name,
              });

              this.eventBus.emit('session:host_transferred', {
                lobbyId: lobby.id,
                oldHostId,
                newHostId: newHost.id,
                newHostName: newHost.name,
                reason: 'Host disconnected (grace period expired)',
              });

              gameLogger.info({
                lobbyId: lobby.id,
                oldHostId,
                newHostId: newHost.id,
                newHostName: newHost.name,
              }, 'Deferred host transfer on grace expiry (Phase 41-02)');
            }
          }
        }

        // Remove player from lobby
        this.removePlayer(playerId);

        // Clean up disconnectedPlayer record
        this.disconnectedPlayers.delete(playerId);

        // Clean up any reconnect tokens for this player
        for (const [tokenString, token] of this.reconnectTokens.entries()) {
          if (token.playerId === playerId) {
            this.reconnectTokens.delete(tokenString);
          }
        }
      }
    }

    return hostTransfers;
  }
}
