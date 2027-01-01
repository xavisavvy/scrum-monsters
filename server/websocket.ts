// Phase 42-02b (2026-05-07): `lobby_updated` is fully retired. All state
// mutations flow through fine-grained events (session:*, combat:*,
// estimation:*). The shared `ServerToClientEvents` interface no longer
// declares it; tsc --noEmit will reject any future emit.

import { Server as SocketIOServer, Socket } from 'socket.io';
import { Server as HTTPServer } from 'http';
import type { RequestHandler } from 'express';
import { randomBytes } from 'crypto';
import { ClientToServerEvents, ServerToClientEvents } from '../shared/gameEvents.js';
import { gameState, setGameStateIO } from './gameState.js';
import { socketLogger, gameLogger, authLogger } from './logger.js';
import { emitGameError, configureGameErrorContext } from './socketErrors.js';
import {
  sessionManager,
  combatManager,
  progressionManager,
  classMasteryManager,
  abilityManager,
  itemManager,
  registerPlayerUserId,
  eventBus,
  estimationManager,
  lobbySpellLog,
  throwManager,
  initializeClientEventEmitter,
  getClientEventEmitter,
  LobbyNotFoundError,
  PlayerNotHostError,
  SessionError,
} from './domains/index.js';
import type { z } from 'zod';
import {
  validatePayload,
  ClientEventSchemas,
  ToggleReadyPayloadSchema,
  BossDamagePlayerPayloadSchema,
} from '../shared/socket-schemas.js';
import { redactLobbyForWire, redactPlayerForWire } from './events/ClientEventEmitter.js';
import { SocketRateLimiter, type RateLimitConfig } from './middleware/socketRateLimiter.js';
import { createProjectileRelayLimiter } from './projectileRelayThrottle.js';
import { createThrowLimiter } from './throwThrottle.js';
import { handleThrowItem, handleSetThrowPreference } from './websocket.throwHandlers.js';
import { isCombatEventBlocked } from '../shared/gameMode.js';
import { handleUpdateGameMode, handleCreateLobby, handleReconnectWithToken, handleDisconnect, handleReviveStart, handleFinalizeEstimate, handleStartBattle, handleSubmitScore, handleProceedNextLevel, handleForceReveal, sendPlayerCombatItems, type HandlerDeps, type EstimationHandlerDeps } from './websocket.handlers.js';
import { handleTransferHost, handleAddCoHost, handleRemoveCoHost, handleRemovePlayer } from './websocket.hostHandlers.js';
import { handleNudgePlayers } from './websocket.nudgeHandler.js';
import { canPerform } from '../shared/permissions.js';
import { handleDevGrantClassXP } from './devClassXPGrant.js';
import { CombatError } from './errors/CombatErrors.js';
import { createCombatRejectionNotifier } from './combatRejection.js';

// Per-event WebSocket rate limits (Security: H-6). ONLY expensive / abusable
// events are listed — high-frequency gameplay events (movement, charge, jump,
// votes, emotes, attacks) are intentionally omitted so real-time
// responsiveness is never throttled. Limits are generous for legitimate use
// and only bite on floods. Skipped entirely under NODE_ENV=test.
const WS_RATE_LIMITS: Readonly<Record<string, RateLimitConfig>> = {
  create_lobby: { capacity: 5, refillPerSec: 0.2 },        // burst 5, ~1 / 5s sustained
  join_lobby: { capacity: 10, refillPerSec: 1 },
  add_tickets: { capacity: 30, refillPerSec: 3 },
  remove_ticket: { capacity: 30, refillPerSec: 3 },
  update_lobby_name: { capacity: 20, refillPerSec: 2 },
  reconnect_with_token: { capacity: 10, refillPerSec: 1 },
  update_jira_settings: { capacity: 20, refillPerSec: 2 },
  update_timer_settings: { capacity: 20, refillPerSec: 2 },
  update_estimation_settings: { capacity: 20, refillPerSec: 2 },
  update_game_mode: { capacity: 10, refillPerSec: 1 },
  youtube_play: { capacity: 20, refillPerSec: 2 },
  transfer_host: { capacity: 5, refillPerSec: 0.5 },
  add_co_host: { capacity: 5, refillPerSec: 0.5 },
  remove_co_host: { capacity: 5, refillPerSec: 0.5 },
  remove_player: { capacity: 10, refillPerSec: 1 }, // a host may remove several in a row
  nudge_players: { capacity: 5, refillPerSec: 0.5 },
};
import {
  recordWebsocketMessageReceived,
  recordWebsocketMessageSent,
  updateLobbyGauges,
  updateWebsocketMetrics,
} from "./metrics.js";
import { registerGameplayMetrics } from "./gameplayMetrics.js";
import { ITEM_DEFINITIONS, type ItemType } from '../shared/itemTypes.js';
import { ITEM_REFUSALS, ITEM_REFUSED_CODE } from '../shared/itemCopy.js';

type InterServerEvents = {};
type SocketData = {
  playerId?: string;
  lobbyId?: string;
  userId?: number; // Authenticated user ID
  username?: string; // Authenticated username
};

export function setupWebSocket(httpServer: HTTPServer, sessionMiddleware?: RequestHandler | null) {
  // Configure CORS based on environment
  const allowedOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map(o => o.trim())
    : (process.env.NODE_ENV === 'production'
        ? ['https://scrummonsters.com', 'https://www.scrummonsters.com']
        : '*');

  // Office network compatible: More frequent pings to keep connections alive through corporate proxies
  const pingTimeout = 45000; // faster detection of dead connections
  const pingInterval = 20000; // 20s - under most proxy idle timeouts (30-60s)
  const connectTimeout = 30000; // initial connection timeout

  const io = new SocketIOServer<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>(httpServer, {
    cors: {
      origin: allowedOrigins,
      methods: ["GET", "POST"],
      credentials: true
    },
    pingTimeout,
    pingInterval,
    connectTimeout,
    transports: ['websocket', 'polling'], // Fallback to polling if websocket fails
    allowUpgrades: true, // Allow upgrading from polling to websocket
    perMessageDeflate: false, // Disable compression for better performance
    httpCompression: false,
    path: '/socket.io/',
    serveClient: false,
    allowEIO3: true, // Support older clients
    cookie: false, // Disable cookies for stateless scaling
    // Max HTTP buffer size for polling fallback
    maxHttpBufferSize: 1e6, // 1MB
    upgradeTimeout: 30000
  });

  socketLogger.info({
    environment: process.env.NODE_ENV === 'production' ? 'Production' : 'Development',
    pingInterval,
    pingTimeout,
    connectTimeout
  }, 'WebSocket server initialized');

  // Share session with Socket.IO for authenticated user detection
  if (sessionMiddleware) {
    io.engine.use(sessionMiddleware);
    socketLogger.info('Session middleware attached to Socket.IO');
  }

  // Pass the io instance to GameState for emitting events
  setGameStateIO(io);

  // Initialize ClientEventEmitter for fine-grained event delivery
  // (call for side effect — singleton, retrieved later via getClientEventEmitter)
  initializeClientEventEmitter(io);
  socketLogger.info('ClientEventEmitter initialized for fine-grained events');

  /**
   * Phase 42-02b: Helper to emit a fine-grained client event with the
   * canonical {seq, timestamp} envelope. Phase 45-05B: delegates to
   * ClientEventEmitter.emitFineGrained so the sequencer stays encapsulated.
   */
  const emitFineGrained = (lobbyId: string, event: keyof ServerToClientEvents, data: Record<string, unknown>): void => {
    getClientEventEmitter()?.emitFineGrained(lobbyId, event, data);
  };

  // Ticket close (next_level / victory) is EstimationManager.closeTicket, which
  // also announces estimation:discussion_ended for the end-of-ticket item award.

  // Connection monitoring for Replit
  let totalConnections = 0;
  // Mutable ref so handleDisconnect (extracted for testability) can decrement it.
  const activeConnections = { value: 0 };
  const disconnectReasons = new Map<string, number>();

  // Position batching for performance - aggregate updates and broadcast every 100ms
  const pendingPositionUpdates = new Map<string, boolean>(); // lobbyId -> hasPendingUpdates
  
  const positionBatchInterval = setInterval(() => {
    // Broadcast batched position updates for each lobby with pending changes
    pendingPositionUpdates.forEach((hasPending, lobbyId) => {
      if (hasPending) {
        const lobby = gameState.getLobby(lobbyId);
        if (lobby && lobby.playerPositions) {
          io.to(lobbyId).emit('players_pos', { positions: lobby.playerPositions });
        }
        pendingPositionUpdates.set(lobbyId, false);
      }
    });
  }, 100); // Batch broadcast every 100ms
  
  // Clean up position updates map when lobbies are destroyed
  const lobbyDestroyedHandler = ({ lobbyId }: { lobbyId: string }) => {
    pendingPositionUpdates.delete(lobbyId);
  };
  eventBus.on('session:lobby_destroyed', lobbyDestroyedHandler);

  // Log connection stats every 5 minutes (unref so it doesn't keep process alive)
  setInterval(() => {
    const connectedSockets = Array.from(io.sockets.sockets.values());
    const hostConnections = connectedSockets.filter(s => {
      const lobby = sessionManager.getPlayerLobby(s.data.playerId || '');
      return lobby && lobby.hostId === s.data.playerId;
    });

    const disconnectReasonsObj: Record<string, number> = {};
    disconnectReasons.forEach((count, reason) => {
      disconnectReasonsObj[reason] = count;
    });

    socketLogger.info({
      totalConnections,
      activeConnections: activeConnections.value,
      hostConnections: hostConnections.length,
      activeLobbies: sessionManager.getLobbyCount(),
      disconnectReasons: disconnectReasonsObj
    }, 'Connection statistics');
  }, 5 * 60 * 1000).unref();

  // Set up revival completion watchdog
  // Phase 50-02: The legacy revival watchdog interval was removed here.
  // CombatManager's self-managing per-session setInterval handles revival
  // ticks, progress, and completion (no external polling needed).

  // Phase 41-02: Disconnected-player sweeper for the SessionManager domain.
  // When a player's grace period expires, processDisconnectedPlayers performs
  // any deferred host transfer (host status is no longer transferred
  // immediately on disconnect — see SessionManager.handlePlayerDisconnect).
  // We emit `host_transferred` here so other clients update their UI.
  const sessionDisconnectSweeperInterval = setInterval(() => {
    try {
      // Phase 50-02: host_transferred fires via eventBus → ClientEventEmitter bridge.
      // session:host_transferred is emitted by SessionManager.processDisconnectedPlayers;
      // ClientEventEmitter delivers it as the wire event 'host_transferred' to the lobby.
      sessionManager.processDisconnectedPlayers();
    } catch (err) {
      socketLogger.error({ err }, 'sessionDisconnectSweeper failed');
    }
  }, 30000);

  // Idle-lobby reaper (Security: H-5). Removes lobbies that have received no
  // client event for LOBBY_IDLE_TTL — i.e. abandoned/orphaned lobbies with no
  // connected clients. Connected clients heartbeat every ~25s (stamping
  // activity via the gateway), so active lobbies are never reaped. Bounds
  // memory together with the MAX_LOBBIES cap.
  const idleLobbyReaperInterval = setInterval(() => {
    try {
      sessionManager.reapIdleLobbies();
    } catch (err) {
      socketLogger.error({ err }, 'idleLobbyReaper failed');
    }
  }, 5 * 60 * 1000);

  // Periodic recompute of the labeled websocketConnections gauge.
  // Many code paths mutate socket.data.lobbyId / socket.data.userId
  // (create_lobby, join_lobby, leave_lobby, reconnect, etc.) without
  // calling updateWebsocketMetrics. Rather than instrumenting every
  // mutation, recompute the buckets on a 5s tick — well within
  // Prometheus's 15s scrape window. The recompute is O(open sockets)
  // and only touches metric state, so it's cheap.
  // The lobby and player gauges are recomputed on the same tick, for the same
  // reason: lobbies and players change on too many paths to instrument each.
  const websocketMetricsInterval = setInterval(() => {
    try {
      updateWebsocketMetrics(io);
      updateLobbyGauges(sessionManager.getLobbies());
    } catch (err) {
      socketLogger.error({ err }, 'websocketMetrics recompute failed');
    }
  }, 5000);

  // Damage, boss defeats and game completions, from the domain event bus.
  registerGameplayMetrics(eventBus);

  configureGameErrorContext({ getLobbyPhase: (id) => sessionManager.getLobby(id)?.gamePhase });

  const lastNudge = new Map<string, number>();

  io.on('connection', (socket: Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>) => {
    totalConnections++;
    activeConnections.value++;

    // Log connection details
    const transport = socket.conn.transport.name;
    const headers = socket.handshake.headers;
    const userAgent = headers['user-agent'] || 'unknown';
    const forwardedFor = headers['x-forwarded-for'] || socket.handshake.address;

    // Extract authenticated user from session (if available)
    // The session is attached via express-session middleware sharing
    // Auth0 bridge middleware writes userId to req.session.userId
    const req = socket.request as { session?: { userId?: number } };
    if (req.session?.userId) {
      const userId = req.session.userId;
      socket.data.userId = userId;
      authLogger.info({ userId }, 'Authenticated user connected');
    }

    socketLogger.info({
      socketId: socket.id,
      transport,
      ip: forwardedFor,
      userAgent: userAgent.substring(0, 100),
      activeConnections: activeConnections.value,
      authenticated: !!socket.data.userId,
      userId: socket.data.userId
    }, 'Player connected');

    // Update Prometheus WebSocket connection gauge
    updateWebsocketMetrics(io);

    // Per-socket rate limiter for expensive/abusable events (Security: H-6).
    // Disabled under test to keep unit/integration tests deterministic.
    const isTest = process.env.NODE_ENV === 'test';
    const rateLimiter = new SocketRateLimiter(WS_RATE_LIMITS);
    const projectileRelayLimiter = createProjectileRelayLimiter();
    const throwLimiter = createThrowLimiter();
    const notifyCombatRejection = createCombatRejectionNotifier();

    // Count every event sent to this socket, including room broadcasts: the
    // adapter notifies each recipient's outgoing listeners.
    socket.onAnyOutgoing((event: string) => {
      recordWebsocketMessageSent(event);
    });

    // Central validation gateway (Security: M-2). Every client event is
    // rate-checked (H-6), then validated against its schema in
    // ClientEventSchemas before the handler runs; malformed/out-of-shape
    // payloads are rejected with a game_error and never reach game state.
    // Replaces ~50 hand-rolled (mostly absent) checks. `disconnect` is a
    // lifecycle event and stays on raw socket.on below.
    const on = <E extends keyof typeof ClientEventSchemas>(
      event: E,
      handler: (data: z.infer<(typeof ClientEventSchemas)[E]>) => void,
    ): void => {
      socket.on(event as keyof ClientToServerEvents, ((raw: unknown) => {
        // Counted before rate limiting and validation: this is traffic received.
        // The label set is bounded: only registered event names reach here.
        recordWebsocketMessageReceived(event as string);
        if (!isTest && !rateLimiter.allow(event as string)) {
          socketLogger.debug({ event, socketId: socket.id }, 'Rate limit exceeded for socket event');
          emitGameError(socket, 'Rate limit exceeded. Please slow down.', { event: String(event), reason: 'rate_limited' });
          return;
        }
        const result = validatePayload(ClientEventSchemas[event] as z.ZodType<unknown>, raw);
        if (!result.success) {
          socketLogger.debug(
            { event, socketId: socket.id, issues: result.error.issues.slice(0, 3) },
            'Rejected invalid socket payload',
          );
          emitGameError(socket, `Invalid ${String(event)} payload`, { event: String(event), reason: 'invalid_payload' });
          return;
        }
        // Stamp lobby activity so the idle-lobby reaper (H-5) never reaps a
        // lobby that is still receiving client events.
        if (socket.data.lobbyId) {
          sessionManager.recordLobbyActivity(socket.data.lobbyId);
        }
        // SIMPLE-02: one guard for every combat-only client event (shared/gameMode.ts
        // COMBAT_ONLY_EVENTS). Dropped silently, like the cosmetic relay drop in
        // player_projectile, so a stale client cannot spam game_error toasts.
        if (socket.data.lobbyId && isCombatEventBlocked(event as string, sessionManager.getLobby(socket.data.lobbyId))) {
          socketLogger.debug({ event, socketId: socket.id }, 'Combat-only event dropped in Simple lobby');
          return;
        }
        // Crash guard: a throw inside any handler must never become an uncaught
        // exception that takes down the whole server. CombatError (and subclasses)
        // are expected domain rejections — e.g. attack_boss arriving during the
        // voting window before combat is active (CombatNotActiveError) — so log
        // them at debug. The player still hears about the ones they can act on
        // (downed, wrong class), throttled per code; see combatRejection.ts.
        // Anything else is a real bug: log it and tell the client, but keep the
        // process alive.
        try {
          handler(result.data as z.infer<(typeof ClientEventSchemas)[E]>);
        } catch (err) {
          if (err instanceof CombatError) {
            socketLogger.debug(
              { event, socketId: socket.id, code: err.code, message: err.message },
              'Combat action rejected (expected domain error)',
            );
            const notice = notifyCombatRejection(err, socket.data.playerId);
            if (notice) emitGameError(socket, notice, { event: String(event), reason: 'combat_rejected' });
          } else {
            socketLogger.error(
              { event, socketId: socket.id, err },
              'Unhandled error in socket handler',
            );
            emitGameError(socket, 'An unexpected error occurred.', { event: String(event), reason: 'internal' });
          }
        }
      }) as never);
    };

    // Assemble deps for the three extracted handlers (MAINT-03).
    // These are the same singletons and closure-local values the handlers
    // previously closed over — no behavior change.
    const handlerDeps: HandlerDeps = {
      gameState,
      io,
      sessionManager,
      progressionManager,
      classMasteryManager,
      registerPlayerUserId,
      itemManager,
      abilityManager,
      activeConnections,
      disconnectReasons,
    };

    const estimationDeps: EstimationHandlerDeps = { gameState, estimationManager, sessionManager, eventBus, emitFineGrained, io };

    on('create_lobby', (data) => { handleCreateLobby(socket, data, handlerDeps); });

    on('join_lobby', ({ lobbyId, playerName }) => {
      try {
        const { lobby, player } = sessionManager.joinLobby(lobbyId, playerName, socket.data.playerId, socket.data.userId);

        // Sync player-lobby mapping to gameState for battle functions
        gameState.syncPlayerToLobby(player.id, lobby);

        // Store player-socket mapping
        socket.data.playerId = player.id;
        socket.data.lobbyId = lobby.id;

        // Join socket room
        socket.join(lobby.id);

        // Generate reconnect token for the joining player
        const reconnectToken = sessionManager.generateReconnectToken(player.id, lobby.id, player.name);

        // Handle late joiners - emit appropriate events based on current lobby phase
        const currentPhase = lobby.gamePhase;

        // Redact secret vote values before any full-lobby emit to this socket
        // (defeats the pre-reveal vote leak on late-join — Security fix H-3).
        const wireLobby = redactLobbyForWire(lobby);
        // D-32: own-player projection is redacted too (duplicate join returns a player who already voted).
        const wirePlayer = redactPlayerForWire(player, lobby.gamePhase);

        if (currentPhase === 'lobby' || currentPhase === 'avatar_selection') {
          // Normal flow - player goes through avatar selection first
          socket.emit('lobby_joined', { lobby: wireLobby, player: wirePlayer });
        } else {
          // Late joiner - skip directly to current phase
          socketLogger.info({ playerName, currentPhase }, 'Late joiner entering active phase');

          // Emit lobby_joined first for state setup
          socket.emit('lobby_joined', { lobby: wireLobby, player: wirePlayer });

          // Then immediately emit the phase-specific event to advance them
          if (currentPhase === 'battle' || currentPhase === 'scoring' || currentPhase === 'discussion' || currentPhase === 'reveal') {
            // Emit battle_started to transition client to battle screen
            if (lobby.boss) {
              socket.emit('battle_started', { lobby: wireLobby, boss: lobby.boss });
              socketLogger.info({ playerName }, 'Late joiner advanced to battle phase');
            }
          }
        }

        socket.emit('lobby_sync', {
          lobby: wireLobby,
          yourPlayer: wirePlayer,
          reconnectToken,
          pendingActions: {},
          stateChanges: {}
        });

        // Send full state event for fine-grained event system initialization
        const emitter = getClientEventEmitter();
        emitter.sendFullState(lobby.id, lobby, socket.id);
        sendPlayerCombatItems(socket, lobby, player.id, handlerDeps);

        // Register player-user mapping and emit progression sync for authenticated users
        if (socket.data.userId) {
          registerPlayerUserId(player.id, socket.data.userId);
          (async () => {
            try {
              await progressionManager.loadPlayerXP(lobby.id, player.id, socket.data.userId!);
              const totalXP = progressionManager.getPlayerXP(lobby.id, player.id);
              const currentLevel = progressionManager.getPlayerLevel(lobby.id, player.id);
              socket.emit('progression:sync', {
                playerId: player.id,
                totalXP,
                currentLevel,
                seq: 0,
                timestamp: Date.now(),
              });
            } catch (err) {
              socketLogger.error({ err }, 'Failed to sync progression for player');
            }
          })();

          // Load class mastery (fire-and-forget, non-blocking)
          (async () => {
            try {
              await classMasteryManager.loadAllClassMastery(lobby.id, player.id, socket.data.userId!);
              // Build mastery data from loaded state
              const masteryData = classMasteryManager.getAllMasteryData(lobby.id, player.id);
              if (Object.keys(masteryData).length > 0) {
                socket.emit('class_mastery:sync', {
                  playerId: player.id,
                  masteryData,
                  seq: 0,
                  timestamp: Date.now(),
                });
              }
            } catch (err) {
              socketLogger.error({ err }, 'Failed to sync class mastery');
            }
          })();
        }

        // Notify other players about the new player joining (for dropping animation)
        // D-32: never broadcast the raw lobby; mid-round joins would leak every vote.
        socket.to(lobby.id).emit('player_joined', { player: wirePlayer, lobby: wireLobby });

        // Removed lobby_updated: session:player_joined event emitted by sessionManager.joinLobby

        socketLogger.info({ playerName, lobbyId, currentPhase }, 'Player joined lobby');
      } catch (error) {
        if (error instanceof LobbyNotFoundError) {
          emitGameError(socket, 'Lobby not found', { event: 'join_lobby', reason: 'not_found' });
        } else if (error instanceof SessionError) {
          emitGameError(socket, error.message, { event: 'join_lobby', reason: 'rejected' });
        } else {
          socketLogger.error({ err: error }, 'Unexpected error in join_lobby');
          emitGameError(socket, 'Failed to join lobby', { event: 'join_lobby', reason: 'internal' });
        }
      }
    });

    on('select_avatar', ({ avatarClass }) => {
      const playerId = socket.data.playerId;
      if (!playerId) return;

      // Track activity for host transfer selection
      sessionManager.recordPlayerActivity(playerId);

      // Get lobby from sessionManager (not legacy gameState)
      const lobby = sessionManager.getPlayerLobby(playerId);
      if (!lobby) return;

      // Find and update player's avatar
      const player = lobby.players.find(p => p.id === playerId);
      if (!player) return;

      // The first pick may come at any time (late joiners). Changing it is for the lobby.
      if (player.hasSelectedAvatar && lobby.gamePhase !== 'lobby') {
        emitGameError(socket, 'You can only change character in the lobby', { event: 'select_avatar', reason: 'rejected' });
        return;
      }

      player.avatar = avatarClass;
      player.avatarClass = avatarClass;
      // Flip the per-player avatar gate. Client GamePage.renderGamePhase()
      // reads this on currentPlayer and stops rendering AvatarSelection once
      // true, dropping the user into the Lobby view. Whole-lobby gating was
      // rejected because the host needs to manage tickets while joiners are
      // still picking — keeping `lobby.gamePhase` at 'lobby' avoids breaking
      // the existing handler guards in this file (lines that check
      // `lobby.gamePhase !== 'lobby'`).
      player.hasSelectedAvatar = true;

      // Phase 45-05B L6: legacy `avatar_selected` emit removed (GamePage
      // handler also removed). All viewers consume session:avatar_selected
      // via eventHandlers.ts — flips hasSelectedAvatar for the own player AND
      // remote peers, which is what the lobby roster needs.
      emitFineGrained(lobby.id, 'session:avatar_selected', { playerId, avatar: avatarClass });
    });

    on('assign_team', ({ playerId: targetPlayerId, team }) => {
      const playerId = socket.data.playerId;
      if (!playerId) return;

      // Track activity for host transfer selection
      sessionManager.recordPlayerActivity(playerId);

      try {
        sessionManager.assignTeam(playerId, targetPlayerId, team);

        // Removed lobby_updated: session:team_changed event emitted by sessionManager.assignTeam
      } catch (error) {
        if (error instanceof PlayerNotHostError) {
          emitGameError(socket, 'Only the host can assign teams', { event: 'assign_team', reason: 'not_host' });
        } else if (error instanceof SessionError) {
          emitGameError(socket, error.message, { event: 'assign_team', reason: 'rejected' });
        } else {
          socketLogger.error({ err: error }, 'Unexpected error in assign_team');
          emitGameError(socket, 'Failed to assign team', { event: 'assign_team', reason: 'internal' });
        }
      }
    });

    on('change_own_team', ({ team }) => {
      const playerId = socket.data.playerId;
      if (!playerId) return;

      // Track activity for host transfer selection
      sessionManager.recordPlayerActivity(playerId);

      try {
        // Get old team before change
        const oldLobby = sessionManager.getPlayerLobby(playerId);
        const oldPlayer = oldLobby?.players.find(p => p.id === playerId);
        const oldTeam = oldPlayer?.team;

        const lobby = sessionManager.changeOwnTeam(playerId, team);

        if (oldTeam && oldTeam !== team) {
          // If switching FROM spectator to voter during active battle
          if (oldTeam === 'spectators' && team !== 'spectators') {
            const combatState = combatManager.getCombatState(lobby.id);
            if (combatState && combatState.boss && combatState.boss.hp > 0) {
              // Kill their minion (no respawn)
              combatManager.handleSpectatorSwitchToVoter(lobby.id, playerId);
              gameLogger.info({ playerId, team }, 'Spectator switched to voter, minion killed');
            }
          }

        }

        // Removed lobby_updated: session:team_changed event emitted by sessionManager.changeOwnTeam
      } catch (error) {
        if (error instanceof SessionError) {
          emitGameError(socket, error.message, { event: 'change_own_team', reason: 'rejected' });
        } else {
          socketLogger.error({ err: error }, 'Unexpected error in change_own_team');
          emitGameError(socket, 'Failed to change team', { event: 'change_own_team', reason: 'internal' });
        }
      }
    });

    on('add_tickets', ({ tickets }) => {
      const playerId = socket.data.playerId;
      if (!playerId) return;

      // Use sessionManager instead of legacy gameState
      const lobby = sessionManager.getPlayerLobby(playerId);
      if (!lobby) return;

      if (!canPerform(lobby, playerId, 'manage_tickets')) return; // Host and co-hosts only

      lobby.tickets.push(...tickets);

      // Phase 42-02b row #3: lobby_updated -> session:tickets_updated.
      emitFineGrained(lobby.id, 'session:tickets_updated', { tickets: lobby.tickets });
      socketLogger.info({ playerId, ticketCount: tickets.length, lobbyId: lobby.id }, 'Host added tickets');
    });

    on('remove_ticket', ({ ticketId }) => {
      const playerId = socket.data.playerId;
      if (!playerId) return;

      // Use sessionManager instead of legacy gameState
      const lobby = sessionManager.getPlayerLobby(playerId);
      if (!lobby) return;

      if (!canPerform(lobby, playerId, 'manage_tickets')) return; // Host and co-hosts only

      lobby.tickets = lobby.tickets.filter(t => t.id !== ticketId);

      // Phase 42-02b row #4: lobby_updated -> session:tickets_updated.
      emitFineGrained(lobby.id, 'session:tickets_updated', { tickets: lobby.tickets });
      socketLogger.info({ playerId, ticketId, lobbyId: lobby.id }, 'Host removed ticket');
    });

    // Explicit leave lobby (user clicked back to menu)
    on('leave_lobby', () => {
      const playerId = socket.data.playerId;
      const lobbyId = socket.data.lobbyId;
      if (!playerId || !lobbyId) return;

      socketLogger.info({ playerId, lobbyId }, 'Player explicitly leaving lobby');

      // Remove player from lobby. session:player_left is emitted from inside
      // removePlayer; we don't read the returned lobby here anymore (the
      // legacy player_left emit that needed it was removed in Phase 45-03).
      sessionManager.removePlayer(playerId);

      // Leave socket room
      socket.leave(lobbyId);

      // Clear socket data
      socket.data.playerId = undefined;
      socket.data.lobbyId = undefined;

      // Phase 45-03: legacy `player_left` emit removed (no client listener).
      // session:player_left is emitted from sessionManager.removePlayer above
      // and handled in eventHandlers.ts:58 (mutates players[] + teams[*]).
    });

    // Update lobby name (host only)
    on('update_lobby_name', ({ name }) => {
      socketLogger.debug({ name }, 'update_lobby_name received');

      const playerId = socket.data.playerId;
      if (!playerId) {
        socketLogger.debug('update_lobby_name: No playerId on socket');
        return;
      }

      const lobby = sessionManager.getPlayerLobby(playerId);
      if (!lobby) {
        socketLogger.debug({ playerId }, 'update_lobby_name: No lobby found for player');
        return;
      }

      if (!canPerform(lobby, playerId, 'lobby_settings')) {
        socketLogger.debug({ playerId }, 'update_lobby_name: Player is not host or co-host');
        return;
      }

      const trimmedName = name?.trim();
      if (!trimmedName || trimmedName.length > 50) {
        socketLogger.debug({ trimmedName }, 'update_lobby_name: Invalid name');
        return;
      }

      lobby.name = trimmedName;
      // Phase 42-02b row #6: lobby_updated -> session:lobby_renamed.
      emitFineGrained(lobby.id, 'session:lobby_renamed', { name: lobby.name });
      socketLogger.info({ playerId, lobbyName: trimmedName }, 'Host renamed lobby');
    });

    // Lobby movement events for 2D sidescroller playground
    on('lobby_player_pos', ({ x, y, direction }) => {
      const playerId = socket.data.playerId;
      const lobbyId = socket.data.lobbyId;
      if (!playerId || !lobbyId) return;

      // Validate that player is in lobby phase
      const lobby = gameState.getLobby(lobbyId);
      if (!lobby || lobby.gamePhase !== 'lobby') {
        socketLogger.debug({ playerId, gamePhase: lobby?.gamePhase }, 'Player tried to move but lobby is not in lobby phase');
        return;
      }

      // Broadcast position to other players in the same lobby
      socket.to(lobbyId).emit('lobby_player_pos', { 
        playerId, 
        x, 
        y, 
        direction 
      });
    });

    on('lobby_player_jump', ({ isJumping }) => {
      const playerId = socket.data.playerId;
      const lobbyId = socket.data.lobbyId;
      if (!playerId || !lobbyId) return;

      // Validate that player is in lobby phase
      const lobby = gameState.getLobby(lobbyId);
      if (!lobby || lobby.gamePhase !== 'lobby') {
        socketLogger.debug({ playerId, gamePhase: lobby?.gamePhase }, 'Player tried to jump but lobby is not in lobby phase');
        return;
      }

      // Broadcast jump state to other players in the same lobby
      socket.to(lobbyId).emit('lobby_player_jump', { 
        playerId,
        isJumping 
      });
    });

    on('player_charge', ({ isCharging, chargePower }: { isCharging: boolean; chargePower?: number }) => {
      const playerId = socket.data.playerId;
      const lobbyId = socket.data.lobbyId;
      
      if (!playerId || !lobbyId) return;

      const lobby = gameState.getLobby(lobbyId);
      if (!lobby || lobby.gamePhase !== 'lobby') {
        return;
      }

      // Broadcast charge state to other players in the same lobby
      socket.to(lobbyId).emit('lobby_player_charge', { 
        playerId,
        isCharging,
        chargePower: chargePower || 0
      });
    });

    on('lobby_emote', ({ message, x, y }) => {
      const playerId = socket.data.playerId;
      const lobbyId = socket.data.lobbyId;
      if (!playerId || !lobbyId) return;

      // Validate that player is in lobby phase
      const lobby = gameState.getLobby(lobbyId);
      if (!lobby || lobby.gamePhase !== 'lobby') {
        socketLogger.debug({ playerId, gamePhase: lobby?.gamePhase }, 'Player tried to emote but lobby is not in lobby phase');
        return;
      }

      // Validate message length to prevent spam
      if (!message || message.length > 100) {
        socketLogger.debug({ playerId, messageLength: message?.length || 0 }, 'Player sent invalid emote message');
        return;
      }

      // S4: remember buff-relevant spells so a rejoining socket can replay them
      lobbySpellLog.record(lobbyId, playerId, message);

      // Broadcast emote to other players in the same lobby
      socket.to(lobbyId).emit('lobby_emote', {
        playerId,
        message: message.trim(),
        x,
        y
      });

      socketLogger.debug({ playerId, lobbyId, message: message.trim() }, 'Player emoted in lobby');
    });

    on('toggle_ready', (data) => {
      const result = validatePayload(ToggleReadyPayloadSchema, data);
      if (!result.success) {
        emitGameError(socket, 'Invalid toggle_ready payload', { event: 'toggle_ready', reason: 'invalid_payload' });
        return;
      }

      const { ready } = result.data;
      const playerId = socket.data.playerId;
      const lobbyId = socket.data.lobbyId;
      if (!playerId || !lobbyId) return;

      const lobby = sessionManager.getLobby(lobbyId);
      if (!lobby) return;

      // Only allow toggling ready in lobby phase
      if (lobby.gamePhase !== 'lobby') return;

      const player = lobby.players.find(p => p.id === playerId);
      if (!player) return;

      player.isReady = ready;

      // Phase 42-02b row #5: lobby_updated -> session:player_ready_changed.
      emitFineGrained(lobbyId, 'session:player_ready_changed', {
        playerId: player.id,
        isReady: !!player.isReady,
      });
      socketLogger.debug({ playerId, lobbyId, ready }, 'Player toggled ready');
    });

    // Handle battle emotes
    on('battle_emote', ({ message, x, y }) => {
      const playerId = socket.data.playerId;
      const lobbyId = socket.data.lobbyId;
      if (!playerId || !lobbyId) return;

      // Validate that player is in battle phase
      const lobby = gameState.getLobby(lobbyId);
      if (!lobby || lobby.gamePhase !== 'battle') {
        socketLogger.debug({ playerId, gamePhase: lobby?.gamePhase }, 'Player tried to battle emote but lobby is not in battle phase');
        return;
      }

      // Validate message length to prevent spam
      if (!message || message.length > 100) {
        socketLogger.debug({ playerId, messageLength: message?.length || 0 }, 'Player sent invalid battle emote message');
        return;
      }

      // Broadcast battle emote to other players in the same lobby
      socket.to(lobbyId).emit('battle_emote', { 
        playerId,
        message: message.trim(),
        x, 
        y 
      });
      
      socketLogger.debug({ playerId, lobbyId, message: message.trim() }, 'Player battle emoted');
    });

    on('start_battle', () => handleStartBattle(socket, estimationDeps));

    on('submit_score', (data) => handleSubmitScore(socket, data, estimationDeps));

    on('update_discussion_vote', ({ score }) => {
      const playerId = socket.data.playerId;
      if (!playerId) return;

      const result = estimationManager.updateDiscussionVote(playerId, score);
      if (result.ok) {
        // Phase 42-02b row #9: lobby_updated -> estimation:discussion_vote_updated.
        emitFineGrained(result.lobby.id, 'estimation:discussion_vote_updated', {
          playerId,
          score,
        });
        // Starts or clears the auto-advance countdown; closeTicket emits the phase change itself.
        estimationManager.evaluateDiscussion(result.lobby.id);
      } else if (result.reason === 'joined_mid_ticket') {
        emitGameError(socket, 'You joined during this ticket. You can vote on the next one.', { event: 'update_discussion_vote', reason: 'rejected' });
      }
    });

    on('attack_boss', ({ damage }) => {
      const playerId = socket.data.playerId;
      if (!playerId) return;

      const result = gameState.attackBoss(playerId, damage);
      if (result) {
        const { lobby, ringAttack } = result;

        // combat:boss_healed for spectator heals is emitted by
        // CombatManager.applySpectatorHealToBoss (v6.0 audit INT-3).
        // MAINT-05: combat:boss_damaged is no longer emitted here.
        // CombatManager.applyBasicDamageToBoss (called via gameState.attackBoss) is the
        // single authoritative emitter for basic-attack boss-damaged events.
        // Removing this manual emit eliminates the double-emit that caused double XP,
        // double damage-boost, and duplicate client HP updates on basic attacks.

        // Phase 45-03: legacy `modifier_updated` emit removed (no client listener).
        // combat:modifier_updated fires from CombatManager.applyDamage on the
        // same call path.

        // If boss performs ring attack, broadcast it
        if (ringAttack) {
          io.to(lobby.id).emit('boss_ring_attack', ringAttack);
        }
      }
    });
    
    // Boss damage to player.
    // This event is client-reported: boss projectile collisions are simulated
    // client-side (PlayerController) and the hit player reports its own damage.
    // It is therefore only valid for a player to report damage to ITSELF.
    // Without the self-target guard, any client could down (or, via a negative
    // value, heal) any player in any lobby and force game_over. (Security: H-1)
    on('boss_damage_player', (data) => {
      const attackerId = socket.data.playerId;
      if (!attackerId) return;

      const validation = validatePayload(BossDamagePlayerPayloadSchema, data);
      if (!validation.success) {
        emitGameError(socket, 'Invalid boss_damage_player payload', { event: 'boss_damage_player', reason: 'invalid_payload' });
        return;
      }
      const { playerId, damage } = validation.data;

      // A player may only report boss damage against themselves.
      if (playerId !== attackerId) {
        socketLogger.warn(
          { attackerId, targetId: playerId },
          'Rejected boss_damage_player targeting another player'
        );
        return;
      }

      const result = gameState.bossDamagePlayer(playerId, damage);
      if (result) {
        // Phase 45-03: legacy `player_attacked` and `game_over` emits removed
        // (no client listeners). combat:player_damaged fires from CombatManager;
        // session:phase_changed fires from gameState.bossDamagePlayer when
        // gameOver flips. Result is consumed only for the side effect of
        // running the gameState mutation.
        void result;
      }
    });

    // Player projectile broadcasting for multiplayer visibility
    on('player_projectile', ({ startX, startY, targetX, targetY, emoji, targetPlayerId }) => {
      // Cosmetic relay only (attack_boss carries the damage): drop silently above
      // 8/s per socket so no game_error toast is sent.
      if (!isTest && !projectileRelayLimiter.allow('player_projectile')) return;

      const playerId = socket.data.playerId;
      if (!playerId) return;

      const lobby = gameState.getLobbyByPlayerId(playerId);
      if (!lobby || lobby.gamePhase !== 'battle') return;

      const player = lobby.players.find(p => p.id === playerId);
      if (!player) return;

      // Client should send percentage coordinates, so just relay them
      // This removes the hardcoded screen dimension assumptions
      socket.to(lobby.id).emit('player_projectile_fired', {
        playerId,
        playerName: player.name,
        startX,
        startY,
        targetX,
        targetY,
        emoji,
        targetPlayerId,
        projectileId: randomBytes(8).toString('hex').substring(0, 13)
      });

      socketLogger.debug({ playerName: player.name, emoji, targetType: targetPlayerId ? 'player' : 'boss' }, 'Broadcasting projectile');
    });

    on('proceed_next_level', () => handleProceedNextLevel(socket, estimationDeps));

    on('abandon_quest', () => {
      const playerId = socket.data.playerId;
      if (!playerId) return;

      const lobby = gameState.abandonQuest(playerId);
      if (lobby) {
        io.to(lobby.id).emit('quest_abandoned', { lobby: redactLobbyForWire(lobby) }); // D-32
        // Phase 42-02b row #12: lobby_updated -> session:phase_changed.
        // quest_abandoned (above) carries the lobby snapshot; this fine-grained
        // event signals the phase transition.
        eventBus.emit('session:phase_changed', {
          lobbyId: lobby.id,
          oldPhase: 'battle',
          newPhase: lobby.gamePhase,
        });
      }
    });

    on('restart_game', () => {
      socketLogger.debug('Server received restart_game event');
      const playerId = socket.data.playerId;
      if (!playerId) {
        socketLogger.debug('No playerId found for restart_game');
        return;
      }

      socketLogger.debug({ playerId }, 'Processing restart_game for player');
      const lobby = gameState.abandonQuest(playerId);
      if (lobby) {
        gameLogger.info({ lobbyId: lobby.id, newPhase: lobby.gamePhase }, 'Game restarted (new game)');
        // Phase 42-02b row #13: lobby_updated -> session:phase_changed.
        eventBus.emit('session:phase_changed', {
          lobbyId: lobby.id,
          oldPhase: 'game_over',
          newPhase: lobby.gamePhase,
        });
      }
    });

    on('return_to_lobby', () => {
      socketLogger.debug('Server received return_to_lobby event');
      const playerId = socket.data.playerId;
      if (!playerId) {
        socketLogger.debug('No playerId found for return_to_lobby');
        return;
      }

      socketLogger.debug({ playerId }, 'Processing return_to_lobby for player');
      const lobby = gameState.returnToLobby(playerId);
      if (lobby) {
        gameLogger.info({ lobbyId: lobby.id, newPhase: lobby.gamePhase }, 'Returned to lobby');
        // Phase 42-02b row #14: lobby_updated -> session:phase_changed.
        eventBus.emit('session:phase_changed', {
          lobbyId: lobby.id,
          oldPhase: 'victory',
          newPhase: lobby.gamePhase,
        });
      } else {
        gameLogger.warn('Failed to return to lobby - gameState.returnToLobby returned null');
      }
    });

    on('force_reveal', () => handleForceReveal(socket, estimationDeps));

    // Host handoff and co-host management (55.1-22). Actor = socket.data.playerId.
    const hostDeps = { sessionManager };
    on('transfer_host', (d) => handleTransferHost(socket, d, hostDeps));
    on('add_co_host', (d) => handleAddCoHost(socket, d, hostDeps));
    on('remove_co_host', (d) => handleRemoveCoHost(socket, d, hostDeps));
    on('remove_player', (d) => handleRemovePlayer(socket, d, hostDeps));
    on('nudge_players', () =>
      handleNudgePlayers(socket, {
        getLobby: (id) => sessionManager.getLobby(id),
        sockets: () => io.sockets.sockets.values(),
        lastNudge,
      }),
    );

    // Throwing (Phase 58). Floods are dropped silently, like the projectile relay.
    const throwDeps = { throwManager };
    on('throw_item', (data) => {
      if (!isTest && !throwLimiter.allow('throw_item')) return;
      handleThrowItem(socket, data, throwDeps);
    });
    on('set_throw_preference', (data) => {
      if (!isTest && !throwLimiter.allow('set_throw_preference')) return;
      handleSetThrowPreference(socket, data, throwDeps);
    });

    on('youtube_play', ({ videoId, url }) => {
      const playerId = socket.data.playerId;
      const lobbyId = socket.data.lobbyId;
      
      if (!playerId || !lobbyId) return;

      // Only allow host to control YouTube music
      const lobby = gameState.getLobby(lobbyId);
      if (!lobby || !canPerform(lobby, playerId, 'youtube')) {
        emitGameError(socket, 'Only the host can control YouTube music', { event: 'youtube_play', reason: 'not_host' });
        return;
      }

      // Broadcast to all players in the lobby
      io.to(lobbyId).emit('youtube_play_synced', { videoId, url });
      socketLogger.debug({ playerId, url }, 'Host started YouTube music');
    });

    on('youtube_stop', () => {
      const playerId = socket.data.playerId;
      const lobbyId = socket.data.lobbyId;
      
      if (!playerId || !lobbyId) return;

      // Only allow host to control YouTube music
      const lobby = gameState.getLobby(lobbyId);
      if (!lobby || !canPerform(lobby, playerId, 'youtube')) {
        emitGameError(socket, 'Only the host can control YouTube music', { event: 'youtube_stop', reason: 'not_host' });
        return;
      }

      // Broadcast to all players in the lobby
      io.to(lobbyId).emit('youtube_stop_synced');
      socketLogger.debug({ playerId }, 'Host stopped YouTube music');
    });

    on('advancePhaseNow', () => {
      try {
        // Identity MUST come from the authenticated socket, never the payload.
        // The previous implementation compared two attacker-supplied values
        // (`lobby.hostId === payload.playerId`), letting any lobby member spoof
        // a host-only phase advance since `hostId` is broadcast to all clients.
        // (Security: H-2)
        const playerId = socket.data.playerId;
        const lobbyId = socket.data.lobbyId;

        // Only allow host to manually advance phases
        const lobby = lobbyId ? gameState.getLobby(lobbyId) : undefined;
        if (!lobbyId || !lobby || !playerId || !canPerform(lobby, playerId, 'run_round')) {
          emitGameError(socket, 'Only the host can manually advance phases', { event: 'advancePhaseNow', reason: 'not_host' });
          return;
        }

        // If phase already advanced past discussion (auto-advance race), silently no-op.
        // The user's intent ("advance past discussion") already happened; toasting an
        // error confuses hosts. Log it for diagnostics only.
        if (lobby.gamePhase !== 'discussion') {
          socketLogger.debug(
            { playerId, lobbyId, gamePhase: lobby.gamePhase },
            'advancePhaseNow ignored: phase already advanced past discussion'
          );
          return;
        }

        const advanced = estimationManager.advanceNow(lobbyId);
        if (advanced) {
          // session:phase_changed (with completedTickets) is emitted inside closeTicket.
          gameLogger.info({ playerId, lobbyId }, 'Host manually advanced phase');
        } else {
          emitGameError(socket, 'Cannot advance phase - consensus not reached', { event: 'advancePhaseNow', reason: 'rejected' });
        }
      } catch (error) {
        socketLogger.error({ err: error }, 'Error in advancePhaseNow');
        emitGameError(socket, 'Failed to advance phase', { event: 'advancePhaseNow', reason: 'internal' });
      }
    });

    // Position sync for combat - batched for performance
    on('player_pos', ({ x, y }: { x: number; y: number }) => {
      const playerId = socket.data.playerId;
      if (!playerId) return;

      const lobby = gameState.updatePlayerPosition(playerId, { x, y });
      if (lobby) {
        // Mark lobby as having pending position updates (will be broadcast in batch)
        pendingPositionUpdates.set(lobby.id, true);
      }
    });

    // Player vs player combat
    on('attack_player', ({ targetId, damage }: { targetId: string; damage: number }) => {
      const playerId = socket.data.playerId;
      if (!playerId) return;

      // For spectators, override target with nearest player
      const lobby = gameState.getLobbyByPlayerId(playerId);
      if (!lobby) return;

      const attacker = lobby.players.find(p => p.id === playerId);
      if (!attacker || attacker.team !== 'spectators') return;

      const actualTargetId = gameState.findNearestTarget(playerId) || targetId;
      const result = gameState.attackPlayer(playerId, actualTargetId, damage);
      
      if (result) {
        // Phase 45-03: legacy `player_attacked`, `modifier_updated`, and
        // `game_over` emits removed (no client listeners).
        // combat:player_damaged + combat:modifier_updated fire from
        // CombatManager.applyDamage; session:phase_changed fires from
        // gameState.attackPlayer when gameOver flips.
        void result;
      }
    });

    // Party healing (priest special ability)
    on('heal_party', () => {
      const playerId = socket.data.playerId;
      const lobbyId = socket.data.lobbyId;
      if (!playerId || !lobbyId) return;

      // Route through CombatManager — the single source of truth for combat HP /
      // downed state. The old gameState.healParty read lobby.playerCombatStates,
      // which combat damage never updates, so it never healed or revived anyone.
      // healParty emits combat:player_healed / combat:player_revived per player via
      // eventBus; the bridge forwards each to clients (floating +N popups / revive).
      // CombatError throws (not-in-combat / not-cleric) are caught by the on() guard.
      combatManager.healParty(lobbyId, playerId);
      gameLogger.info({ playerId, lobbyId }, 'Cleric healed/revived party');
    });

    // Revival system
    // Phase 45-04: legacy revive_progress/revive_cancelled socket emits
    // replaced by eventBus.emit('combat:revival_started' / '...:cancelled')
    // so the bridge surfaces them to the new client handlers.
    on('revive_start', (data: { targetId: string }) => {
      // CombatError (RevivalNotAllowedError) propagates to the on() gateway,
      // which maps it through notifyCombatRejection.
      handleReviveStart(socket, data, { sessionManager, combatManager });
    });

    // revive_cancel and revive_tick were removed (v6.0 audit INT-4): no client
    // ever sent them. CombatManager runs each revive channel on its own timer
    // and cancels it on damage, downs, leaves and combat end.

    // Jumping state sync
    on('player_jump', ({ isJumping }: { isJumping: boolean }) => {
      const playerId = socket.data.playerId;
      if (!playerId) return;

      const lobby = gameState.setPlayerJumping(playerId, isJumping);
      if (lobby) {
        // Removed lobby_updated: jumping state is transient, not critical for sync
      }
    });

    // Timer settings update
    on('update_timer_settings', ({ timerSettings }) => {
      const playerId = socket.data.playerId;
      if (!playerId) return;

      try {
        const lobby = sessionManager.updateTimerSettings(playerId, timerSettings);
        // Phase 42-02b row #19: lobby_updated -> session:settings_updated.
        emitFineGrained(lobby.id, 'session:settings_updated', { timerSettings: lobby.timerSettings });
      } catch (err) {
        emitGameError(socket, (err as Error).message, { event: 'update_timer_settings', reason: 'rejected' });
      }
    });

    on('update_jira_settings', ({ jiraSettings }) => {
      const playerId = socket.data.playerId;
      if (!playerId) return;

      try {
        const lobby = sessionManager.updateJiraSettings(playerId, jiraSettings);
        // Phase 42-02b row #20: lobby_updated -> session:settings_updated.
        emitFineGrained(lobby.id, 'session:settings_updated', { jiraSettings: lobby.jiraSettings });
      } catch (err) {
        emitGameError(socket, (err as Error).message, { event: 'update_jira_settings', reason: 'rejected' });
      }
    });

    on('update_estimation_settings', ({ estimationSettings }) => {
      const playerId = socket.data.playerId;
      if (!playerId) return;

      try {
        const lobby = sessionManager.updateEstimationSettings(playerId, estimationSettings);
        // Phase 42-02b row #21: lobby_updated -> session:settings_updated.
        // (42-02a designed this payload shape; this is its first emit site.)
        emitFineGrained(lobby.id, 'session:settings_updated', { estimationSettings: lobby.estimationSettings });
        gameLogger.info({ playerId, lobbyId: lobby.id }, 'Estimation settings updated');
      } catch (err) {
        emitGameError(socket, (err as Error).message, { event: 'update_estimation_settings', reason: 'rejected' });
      }
    });

    on('update_game_mode', (data) => {
      handleUpdateGameMode(socket, data, { sessionManager, combatManager, emitFineGrained });
    });

    // Reconnection handler
    on('reconnect_with_token', (data) => { handleReconnectWithToken(socket, data, handlerDeps); });

    // Client heartbeat to prevent infrastructure timeouts (Cloudflare/Replit ~2min idle limit)
    on('client_heartbeat', () => {
      // Simply acknowledge - the act of receiving this message resets infrastructure idle timers
      const playerId = socket.data.playerId;
      if (playerId) {
        socketLogger.debug({ playerId }, 'Heartbeat received');
      }
    });

    // Handle missed events request (sequence gap recovery)
    on('request_missed_events', ({ lastSeq }) => {
      const lobbyId = socket.data.lobbyId;
      if (!lobbyId) {
        socketLogger.warn('request_missed_events: No lobbyId in socket data');
        return;
      }

      const emitter = getClientEventEmitter();
      const missedEvents = emitter.getMissedEvents(lobbyId, lastSeq);

      if (missedEvents === null) {
        // Gap too large, send full state refresh
        socketLogger.info({ lobbyId }, 'Gap too large, sending full state');
        const lobby = sessionManager.getLobby(lobbyId);
        if (lobby) {
          emitter.sendFullState(lobbyId, lobby, socket.id);
          const playerId = socket.data.playerId;
          if (playerId) sendPlayerCombatItems(socket, lobby, playerId, handlerDeps);
        }
      } else if (missedEvents.length > 0) {
        // Send missed events
        socketLogger.debug({ missedEventCount: missedEvents.length, socketId: socket.id }, 'Sending missed events');
        socket.emit('system:missed_events', { events: missedEvents });
      }
      // If missedEvents is empty array, client is caught up - no action needed
    });

    // ============================================================================
    // ESTIMATION DOMAIN HANDLERS
    // ============================================================================
    //
    // Phase 45-05B: removed 8 dead handlers (start_estimation, cast_vote,
    // change_vote, pause_voting_timer, resume_voting_timer, extend_voting_timer,
    // force_estimate, enter_discussion). Each was registered with `as any`
    // because the event was never declared in ClientToServerEvents — and no
    // client ever emitted them. They date back to Phase 03 design; the live
    // estimation flow runs through submit_score / update_discussion_vote /
    // finalize_estimate plus host-side phase transitions driven by the
    // gameState's discussion flow.

    // Finalize estimate (host only during discussion). Runs through
    // EstimationManager, which owns the live discussion; see handleFinalizeEstimate.
    on('finalize_estimate', (data) => {
      handleFinalizeEstimate(socket, data, { estimationManager });
    });

    // ============================================================================
    // COMBAT DOMAIN HANDLERS (using CombatManager)
    // ============================================================================
    //
    // Phase 45-05B: removed dead start_combat / heal_teammate handlers (both
    // `as any` — never declared in ClientToServerEvents and no client emit).
    // Combat is initialized by GameState during phase transition; healing is
    // routed through use_ability / heal_party.

    // Player uses class ability
    on('use_ability', ({ abilityId }: { abilityId: string }) => {
      const playerId = socket.data.playerId;
      if (!playerId) return;

      // Get lobby for phase validation
      const lobby = sessionManager.getPlayerLobby(playerId);
      if (!lobby) {
        emitGameError(socket, 'Not in a lobby', { event: 'use_ability', reason: 'not_in_lobby' });
        return;
      }

      // Validate combat phase
      if (lobby.gamePhase !== 'battle') {
        emitGameError(socket, 'Abilities only usable in battle phase', { event: 'use_ability', reason: 'wrong_phase' });
        return;
      }

      // Attempt ability use (AbilityManager validates cooldown, mastery, combat state)
      const result = abilityManager.useAbility(lobby.id, playerId, abilityId);

      if (!result.success) {
        emitGameError(socket, result.error || 'Ability use failed', { event: 'use_ability', reason: 'rejected' });
        return;
      }

      // Success - events emitted by AbilityManager and effect handlers in domains/index.ts
      gameLogger.debug({ playerId, abilityId }, 'Player used ability');
    });

    // Dev-only class XP grant. The environment check lives inside the handler and is the
    // security boundary (the hidden client button is not).
    on('dev_grant_class_xp', (data) => {
      handleDevGrantClassXP(socket, data, { classMasteryManager, nodeEnv: process.env.NODE_ENV });
    });

    on('use_item', ({ itemType }: { itemType: string }) => {
      const playerId = socket.data.playerId;
      if (!playerId) return;

      // Every refusal carries one code, so the client shows it in one place (D-14).
      const refuse = (message: string, reason: 'not_in_lobby' | 'wrong_phase' | 'invalid_payload' | 'rejected') =>
        emitGameError(socket, { message, code: ITEM_REFUSED_CODE }, { event: 'use_item', reason });

      const lobby = sessionManager.getPlayerLobby(playerId);
      if (!lobby) {
        refuse('Not in a lobby', 'not_in_lobby');
        return;
      }

      if (lobby.gamePhase !== 'battle') {
        refuse(ITEM_REFUSALS.notInBattle, 'wrong_phase');
        return;
      }

      // Own keys only: "toString" and "__proto__" are not items.
      if (!Object.prototype.hasOwnProperty.call(ITEM_DEFINITIONS, itemType)) {
        refuse(`Unknown item type: ${itemType}`, 'invalid_payload');
        return;
      }
      const result = itemManager.useItem(lobby.id, playerId, itemType as ItemType);
      if (!result.success) {
        refuse(result.error || 'Item use failed', 'rejected');
        return;
      }

      gameLogger.debug({ playerId, itemType }, 'Player used item');
    });

    // Phase 45-05B: removed dead start_revival / cancel_revival handlers (both
    // `as any`). The live revival flow is revive_start, bound earlier in this file.

    // Attack minion (player targeting spectator minion)
    on('attack_minion', (data: { minionPlayerId: string }) => {
      try {
        const playerId = socket.data.playerId;
        const lobbyId = socket.data.lobbyId;
        if (!playerId || !lobbyId) return;

        const damage = combatManager.playerAttackMinion(
          lobbyId,
          playerId,
          data.minionPlayerId
        );

        // Combat events are emitted by CombatManager, no additional emit needed
        gameLogger.debug({ playerId, minionPlayerId: data.minionPlayerId, damage }, 'Player attacked minion');
      } catch (error) {
        emitGameError(socket, (error as Error).message, { event: 'attack_minion', reason: 'rejected' });
      }
    });

    socket.on('disconnect', (reason) => { handleDisconnect(socket, reason, handlerDeps); });
  });

  // Return both io and a cleanup function for graceful shutdown
  return {
    io,
    cleanup: () => {
      clearInterval(positionBatchInterval);
      clearInterval(websocketMetricsInterval);
      clearInterval(sessionDisconnectSweeperInterval);
      clearInterval(idleLobbyReaperInterval);
      eventBus.off('session:lobby_destroyed', lobbyDestroyedHandler);
      pendingPositionUpdates.clear();
    }
  };
}
