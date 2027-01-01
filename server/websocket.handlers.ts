import type { VoteValue } from '../shared/voteValue.js';
/**
 * Extracted socket handler functions (MAINT-03)
 *
 * Standalone functions for create_lobby, reconnect_with_token, disconnect, and
 * (Phase 53-01) start_battle, submit_score, proceed_next_level, force_reveal.
 * Extracted from setupWebSocket so they can be unit-tested via makeMockSocket
 * without a live Socket.IO server.
 *
 * These are called from setupWebSocket with the same deps they previously
 * closed over — production behavior is byte-identical.
 */

import { Server as SocketIOServer, Socket } from 'socket.io';
import { ClientToServerEvents, ServerToClientEvents } from '../shared/gameEvents.js';
import { socketLogger, gameLogger } from './logger.js';
import {
  getClientEventEmitter,
  SessionError,
} from './domains/index.js';
import { GameStateManager } from './gameState.js';
import { redactLobbyForWire, redactPlayerForWire } from './events/ClientEventEmitter.js';
import { recordLobbyCreated, updateWebsocketMetrics } from './metrics.js';
import type { SessionManager } from './domains/SessionManager.js';
import type { ProgressionManager } from './domains/ProgressionManager.js';
import type { ClassMasteryManager } from './domains/ClassMasteryManager.js';
import type { CombatManager } from './domains/CombatManager.js';
import type { EstimationManager } from './domains/EstimationManager.js';
import type { ScopedEventBus } from './events/index.js';
import { findNextLevelTicket } from './ticketProgression.js';
import { canPerform } from '../shared/permissions.js';
import type { FinalizeEstimatePayload } from '../shared/socket-schemas.js';
import { emitGameError } from './socketErrors.js';
import { isSimpleMode, type GameMode } from '../shared/gameMode.js';
import type { ItemManager } from './domains/ItemManager.js';
import type { AbilityManager } from './domains/AbilityManager.js';
import type { Lobby } from '../shared/gameEvents.js';
import { invitePath } from '../shared/invitePath.js';
import { PlayerNotHostError } from './errors/SessionErrors.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, {}, {
  playerId?: string;
  lobbyId?: string;
  userId?: number;
  username?: string;
}>;

export interface HandlerDeps {
  gameState: GameStateManager;
  io: SocketIOServer;
  sessionManager: SessionManager;
  progressionManager: ProgressionManager;
  classMasteryManager: ClassMasteryManager;
  registerPlayerUserId: (playerId: string, userId: number) => void;
  itemManager: Pick<ItemManager, 'getInventory'>;
  abilityManager: Pick<AbilityManager, 'getActiveCooldowns'>;
  activeConnections: { value: number };
  disconnectReasons: Map<string, number>;
}

// ---------------------------------------------------------------------------
// What a rejoining socket is sent again (Phase 60)
// ---------------------------------------------------------------------------

/**
 * Send one socket its own class mastery, running cooldowns and item counts, which a
 * reload loses. Guests have no saved mastery to load, so this is the only place they
 * get it back, and without it their unlocked abilities show as locked.
 * Call after sendFullState: the client takes its player id and sequence from it.
 * `playerId` must be the server's own id for this session, never a client's.
 */
export function sendPlayerCombatItems(
  socket: AppSocket,
  lobby: Lobby,
  playerId: string,
  deps: Pick<HandlerDeps, 'itemManager' | 'abilityManager' | 'classMasteryManager'>,
): void {
  if (isSimpleMode(lobby)) return;

  const masteryData = deps.classMasteryManager.getAllMasteryData(lobby.id, playerId);
  if (Object.keys(masteryData).length > 0) {
    socket.emit('class_mastery:sync', { playerId, masteryData, seq: 0, timestamp: Date.now() });
  }

  // The client keeps cooldowns only during a battle: it clears them on leaving one.
  if (lobby.gamePhase === 'battle') {
    // The seq the full state carried, so the client sees no gap.
    const seq = getClientEventEmitter().getCurrentSeq(lobby.id);
    const timestamp = Date.now();
    for (const { abilityId, expiresAt } of deps.abilityManager.getActiveCooldowns(lobby.id, playerId)) {
      socket.emit('ability:cooldown_started', {
        playerId,
        abilityId,
        durationMs: Math.max(0, expiresAt - timestamp),
        expiresAt,
        seq,
        timestamp,
      });
    }
  }

  socket.emit('item:inventory', {
    playerId,
    counts: Object.fromEntries(deps.itemManager.getInventory(lobby.id, playerId)),
  });
}

// ---------------------------------------------------------------------------
// create_lobby handler
// ---------------------------------------------------------------------------

export async function handleCreateLobby(
  socket: AppSocket,
  data: { lobbyName: string; hostName: string; initialSettings?: unknown },
  deps: HandlerDeps,
): Promise<void> {
  const { lobbyName, hostName, initialSettings } = data;
  try {
    const lobby = deps.sessionManager.createLobby(
      hostName,
      lobbyName,
      initialSettings as Parameters<SessionManager['createLobby']>[2],
    );

    recordLobbyCreated();

    // Sync player-lobby mapping to gameState for battle functions
    deps.gameState.syncPlayerToLobby(lobby.hostId, lobby);

    // Get the correct host based on environment
    const host = process.env.NODE_ENV === 'production'
      ? 'https://scrummonsters.com'
      : `http://localhost:${process.env.PORT || '5001'}`;
    const inviteLink = `${host}${invitePath(lobby)}`;

    // Store player-socket mapping
    socket.data.playerId = lobby.hostId;
    socket.data.lobbyId = lobby.id;

    // Join socket room
    socket.join(lobby.id);

    // Generate reconnect token for the host
    const reconnectToken = deps.sessionManager.generateReconnectToken(lobby.hostId, lobby.id, hostName);

    // createLobby already emitted events, before this socket joined the room.
    // `lobby` contains them, so the host starts after them instead of asking
    // for them again when the first event of their own arrives.
    const seq = getClientEventEmitter().getCurrentSeq(lobby.id);
    socket.emit('lobby_created', { lobby, inviteLink, seq });
    socket.emit('lobby_sync', {
      lobby,
      yourPlayer: lobby.players[0],
      reconnectToken,
      pendingActions: {},
      stateChanges: {},
    });

    // Register player-user mapping and emit progression sync for authenticated users
    if (socket.data.userId) {
      deps.registerPlayerUserId(lobby.hostId, socket.data.userId);
      (async () => {
        try {
          await deps.progressionManager.loadPlayerXP(lobby.id, lobby.hostId, socket.data.userId!);
          const totalXP = deps.progressionManager.getPlayerXP(lobby.id, lobby.hostId);
          const currentLevel = deps.progressionManager.getPlayerLevel(lobby.id, lobby.hostId);
          socket.emit('progression:sync', {
            playerId: lobby.hostId,
            totalXP,
            currentLevel,
            seq: 0,
            timestamp: Date.now(),
          });
        } catch (err) {
          socketLogger.error({ err }, 'Failed to sync progression for host');
        }
      })();

      // Load class mastery (fire-and-forget, non-blocking)
      (async () => {
        try {
          await deps.classMasteryManager.loadAllClassMastery(lobby.id, lobby.hostId, socket.data.userId!);
          // Build mastery data from loaded state
          const masteryData = deps.classMasteryManager.getAllMasteryData(lobby.id, lobby.hostId);
          if (Object.keys(masteryData).length > 0) {
            socket.emit('class_mastery:sync', {
              playerId: lobby.hostId,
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

    socketLogger.info({ lobbyId: lobby.id, hostName }, 'Lobby created');
  } catch (error) {
    socketLogger.error({ err: error }, 'Error creating lobby');
    if (error instanceof SessionError) {
      emitGameError(socket, (error as Error).message, { event: 'create_lobby', reason: 'rejected' });
    } else {
      emitGameError(socket, 'Failed to create lobby', { event: 'create_lobby', reason: 'internal' });
    }
  }
}

// ---------------------------------------------------------------------------
// reconnect_with_token handler
// ---------------------------------------------------------------------------

export async function handleReconnectWithToken(
  socket: AppSocket,
  data: { reconnectToken: string },
  deps: HandlerDeps,
): Promise<void> {
  const { reconnectToken } = data;
  try {
    const response = deps.sessionManager.attemptPlayerReconnect(reconnectToken);

    if (response.result === 'success' && response.lobbySync) {
      const { lobbySync } = response;
      const playerId = lobbySync.yourPlayer.id;
      const lobbyId = lobbySync.lobby.id;

      // Sync player-lobby mapping to gameState for battle functions
      deps.gameState.syncPlayerToLobby(playerId, lobbySync.lobby);

      // Update socket data
      socket.data.playerId = playerId;
      socket.data.lobbyId = lobbyId;

      // Join socket room
      socket.join(lobbyId);

      // Send successful reconnection response. Redact secret vote values
      // from the synced lobby during pre-reveal phases — both `lobby_sync`
      // and the `lobbySync` nested in `reconnect_response` carry the full
      // lobby on the wire, so both must be redacted (Security fix H-3).
      // D-32: redact both the lobby and yourPlayer (own vote must not echo back pre-reveal).
      const wireSync = {
        ...lobbySync,
        lobby: redactLobbyForWire(lobbySync.lobby),
        yourPlayer: redactPlayerForWire(lobbySync.yourPlayer, lobbySync.lobby.gamePhase),
      };
      socket.emit('lobby_sync', wireSync);
      socket.emit('reconnect_response', { ...response, lobbySync: wireSync });

      // Reinitialize fine-grained event sequence for reconnected player
      const emitter = getClientEventEmitter();
      emitter.sendFullState(lobbyId, lobbySync.lobby, socket.id);
      sendPlayerCombatItems(socket, lobbySync.lobby, playerId, deps);

      // Register player-user mapping and emit progression sync for authenticated users
      if (socket.data.userId) {
        deps.registerPlayerUserId(playerId, socket.data.userId);
        (async () => {
          try {
            await deps.progressionManager.loadPlayerXP(lobbyId, playerId, socket.data.userId!);
            const totalXP = deps.progressionManager.getPlayerXP(lobbyId, playerId);
            const currentLevel = deps.progressionManager.getPlayerLevel(lobbyId, playerId);
            socket.emit('progression:sync', {
              playerId,
              totalXP,
              currentLevel,
              seq: 0,
              timestamp: Date.now(),
            });
          } catch (err) {
            socketLogger.error({ err }, 'Failed to sync progression on reconnect');
          }
        })();

        // Load class mastery (fire-and-forget, non-blocking)
        (async () => {
          try {
            await deps.classMasteryManager.loadAllClassMastery(lobbyId, playerId, socket.data.userId!);
            // Build mastery data from loaded state
            const masteryData = deps.classMasteryManager.getAllMasteryData(lobbyId, playerId);
            if (Object.keys(masteryData).length > 0) {
              socket.emit('class_mastery:sync', {
                playerId,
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

      // Phase 45-03: legacy `player_reconnected` emit removed (no client listener).
      // Reconnecting client receives lobby_sync above; other clients aren't
      // notified at the socket layer today (no toast UX consumed this).
      // Reconnecting client receives the full
      // lobby state above via lobby_sync + sendFullState.

      socketLogger.info({ playerId, playerName: lobbySync.yourPlayer.name }, 'Player reconnected successfully');
    } else {
      // Send failed reconnection response
      socket.emit('reconnect_response', response);
      socketLogger.warn({ message: response.message }, 'Reconnection failed');
    }
  } catch (error) {
    socketLogger.error({ err: error }, 'Error handling reconnect');
    socket.emit('reconnect_response', {
      result: 'server_error',
      message: 'Server error during reconnection',
    });
  }
}

// ---------------------------------------------------------------------------
// disconnect handler
// ---------------------------------------------------------------------------

export function handleDisconnect(
  socket: AppSocket,
  reason: string,
  deps: HandlerDeps,
): void {
  deps.activeConnections.value--;
  const playerId = socket.data.playerId;
  const lobbyId = socket.data.lobbyId;

  // Update Prometheus WebSocket connection gauge
  updateWebsocketMetrics(deps.io);

  // Track disconnect reasons for monitoring
  deps.disconnectReasons.set(reason, (deps.disconnectReasons.get(reason) || 0) + 1);

  // Enhanced logging for host disconnects
  const lobby = lobbyId ? deps.sessionManager.getLobby(lobbyId) : null;
  const lobbyHostId = lobby?.hostId;
  const isHost = lobby && lobbyHostId === playerId;

  // Phase 41-02: include playerId and lobbyHostId so future host/player-id
  // asymmetries (e.g. socket.data.playerId being overwritten by a phantom
  // join) are observable directly from disconnect logs.
  socketLogger.info({
    socketId: socket.id,
    reason,
    isHost,
    playerId,
    lobbyHostId,
    lobbyId,
    activeConnections: deps.activeConnections.value,
  }, 'Player disconnected');

  // A player who already reconnected on another socket is still here. This
  // happens when the server notices a dead socket only after its client came
  // back on a new one (network blip: up to pingInterval + pingTimeout). Marking
  // them disconnected would evict them, and move host, at grace expiry while
  // they are playing.
  const liveElsewhere = Boolean(
    playerId &&
    lobbyId &&
    [...(deps.io.sockets.adapter.rooms.get(lobbyId) ?? [])].some(
      (id) => id !== socket.id && deps.io.sockets.sockets.get(id)?.data.playerId === playerId,
    ),
  );
  if (liveElsewhere) {
    socketLogger.info({ playerId, lobbyId, socketId: socket.id }, 'Superseded socket closed; player is still connected');
    return;
  }

  if (playerId) {
    // Use SessionManager reconnection system
    const disconnectResult = deps.sessionManager.handlePlayerDisconnect(playerId);
    if (disconnectResult && lobbyId) {
      const { disconnectedPlayer, hostTransfer } = disconnectResult;

      // Phase 45-03: legacy `player_disconnected` emit removed (no client listener).
      // Player remains in lobby during grace; the players[].isConnected
      // flag (set elsewhere) drives any visual dim.

      const graceMinutes = Math.floor((disconnectedPlayer.graceExpiresAt - Date.now()) / 60000);
      socketLogger.info({
        playerId,
        playerName: disconnectedPlayer.playerName,
        graceMinutes,
      }, 'Player can reconnect during grace period');

      // Phase 41-02: host transfer is now deferred until grace expiry
      // (see SessionManager.processDisconnectedPlayers + the
      // sessionDisconnectSweeper interval above). hostTransfer is always
      // undefined on the disconnect path post-Phase-41-02; this branch is
      // retained as a no-op safety net for any future code path that
      // re-introduces immediate transfer.
      if (hostTransfer) {
        deps.io.to(lobbyId).emit('host_transferred', {
          oldHostId: hostTransfer.oldHostId,
          newHostId: hostTransfer.newHostId,
          newHostName: hostTransfer.newHostName,
          reason: 'Host disconnected',
        });

        // Phase 42-02b row #23: lobby_updated removed;
        // host_transferred above is the canonical signal.
        socketLogger.info({
          oldHostId: hostTransfer.oldHostId,
          newHostId: hostTransfer.newHostId,
          newHostName: hostTransfer.newHostName,
        }, 'Host transferred due to disconnect');
      }
    } else {
      // Fallback to old behavior if reconnection setup fails
      const updatedLobby = deps.sessionManager.removePlayer(playerId);
      if (updatedLobby && lobbyId) {
        // Phase 45-03: legacy `player_disconnected` emit removed (no client listener).
        // session:player_left fires from sessionManager.removePlayer above.
      }
      socketLogger.warn({ playerId }, 'Player removed immediately (reconnection unavailable)');
    }
  }
}

// ---------------------------------------------------------------------------
// revive_start handler
// ---------------------------------------------------------------------------

/**
 * Starts a revival for the acting player.
 *
 * Deliberately has no try/catch: CombatManager.startRevival throws
 * RevivalNotAllowedError for non-healer classes, and its raw message contains
 * the internal player id. Letting the CombatError propagate to the on()
 * gateway routes it through notifyCombatRejection (friendly, throttled, no
 * ids). The old local catch leaked the raw message (UAT walkthrough stop 4,
 * 2026-12-10).
 */
/** What the host is told when finalize_estimate is refused (no ids, no lobby code). */
const FINALIZE_REJECTIONS = {
  not_in_discussion: 'The estimate can only be finalized during team discussion.',
  not_host: 'Only the host can finalize the estimate.',
  pick_required: 'Pick a value for each team that has not agreed.',
  team_locked: 'That team has already agreed or did not vote, so its value cannot be picked.',
  invalid_estimate: 'Pick one of the values that team voted for.',
  not_on_deck: 'Pick a value from the estimation deck.',
  ticket_pick_required: 'No team is taking part in this ticket. Pick one value for the ticket.',
  ticket_pick_not_allowed: 'A team voted on this ticket, so pick a value for each team that has not agreed instead.',
} as const;

/**
 * finalize_estimate (Phase 63 D-07..D-10): the host closes a discussion by
 * picking a value per team that is split (one of that team's votes) or all '?'
 * (a deck value). Agreed teams keep their value. D-16: when nobody took part
 * the host sends one `storyPoints` deck value instead. Goes through
 * EstimationManager, which owns the live discussion and re-validates the picks.
 */
export function handleFinalizeEstimate(
  socket: AppSocket,
  data: FinalizeEstimatePayload,
  deps: { estimationManager: Pick<EstimationManager, 'hostFinalize'> },
): void {
  const playerId = socket.data.playerId;
  const lobbyId = socket.data.lobbyId;
  if (!playerId || !lobbyId) {
    emitGameError(socket, 'Not in a lobby', { event: 'finalize_estimate', reason: 'not_in_lobby' });
    return;
  }

  try {
    // D-16: copy only the three known keys; identity comes from socket.data, never the payload.
    const picks = { developers: data.developers, qa: data.qa, storyPoints: data.storyPoints };
    const result = deps.estimationManager.hostFinalize(lobbyId, playerId, picks);
    if (!result.ok) {
      emitGameError(socket, FINALIZE_REJECTIONS[result.reason], { event: 'finalize_estimate', reason: 'rejected' });
      return;
    }
    socketLogger.info({ lobbyId, picks }, 'Host finalized estimate');
  } catch (err) {
    socketLogger.error({ err, lobbyId, playerId }, 'finalize_estimate failed');
    emitGameError(socket, "Couldn't finalize the estimate. Please try again.", { event: 'finalize_estimate', reason: 'internal' });
  }
}

export function handleReviveStart(
  socket: AppSocket,
  data: { targetId: string },
  deps: {
    sessionManager: Pick<SessionManager, 'getPlayerLobby'>;
    combatManager: Pick<CombatManager, 'startRevival'>;
  },
): void {
  const playerId = socket.data.playerId;
  if (!playerId) return;
  // Phase 50-02: CombatManager self-manages the 100ms interval and emits
  // combat:revival_started internally; do not duplicate the emit here.
  const lobby = deps.sessionManager.getPlayerLobby(playerId);
  if (!lobby) return;
  const success = deps.combatManager.startRevival(lobby.id, playerId, data.targetId);
  if (!success) {
    emitGameError(socket, 'Cannot start revival', { event: 'revive_start', reason: 'rejected' });
  }
}

// ---------------------------------------------------------------------------
// Estimation round handlers (Phase 53-01)
// Moved verbatim out of setupWebSocket so tests can call them without a live
// Socket.IO server. Behavior is unchanged; dependencies are explicit.
// ---------------------------------------------------------------------------

export interface EstimationHandlerDeps {
  gameState: Pick<GameStateManager, 'startBattle'>;
  estimationManager: Pick<EstimationManager, 'revealRound' | 'forceReveal' | 'beginRound' | 'castVote' | 'handlePhaseChanged'>;
  sessionManager: Pick<SessionManager, 'getPlayerLobby' | 'getLobby' | 'recordPlayerActivity'>;
  eventBus: Pick<ScopedEventBus, 'emit'>;
  emitFineGrained: (lobbyId: string, event: keyof ServerToClientEvents, data: Record<string, unknown>) => void;
  io: Pick<SocketIOServer, 'to'>;
}

/** start_battle: host moves the lobby from lobby to the first battle. */
export function handleStartBattle(socket: AppSocket, deps: EstimationHandlerDeps): void {
  const playerId = socket.data.playerId;
  socketLogger.debug({ socketId: socket.id, playerId }, 'start_battle received');

  if (!playerId) {
    socketLogger.debug('No playerId found in socket data');
    return;
  }

  // Use sessionManager to get the lobby (not gameState which has stale mappings)
  const lobby = deps.sessionManager.getPlayerLobby(playerId);
  if (!lobby) {
    socketLogger.debug({ playerId }, 'No lobby found for player via sessionManager');
    return;
  }

  // Check if player is host
  if (!canPerform(lobby, playerId, 'run_round')) {
    socketLogger.debug({ playerId }, 'Player is not host or co-host, cannot start battle');
    emitGameError(socket, 'Only the host can start the battle', { event: 'start_battle', reason: 'not_host' });
    return;
  }

  // Check if there are tickets
  if (!lobby.tickets || lobby.tickets.length === 0) {
    socketLogger.debug({ lobbyId: lobby.id }, 'No tickets in lobby');
    emitGameError(socket, 'Add at least one ticket before starting', { event: 'start_battle', reason: 'rejected' });
    return;
  }

  // Check if there's at least one non-spectator player
  const activeVoters = lobby.players.filter(p => p.team !== 'spectators');
  if (activeVoters.length === 0) {
    socketLogger.debug({ lobbyId: lobby.id }, 'No active voters in lobby');
    emitGameError(socket, 'At least one player must be on a voting team', { event: 'start_battle', reason: 'rejected' });
    return;
  }

  gameLogger.info({ lobbyId: lobby.id, ticketCount: lobby.tickets.length }, 'Starting battle');
  const result = deps.gameState.startBattle(playerId, lobby.tickets);
  if (result) {
    if ('error' in result) {
      // Send error message to the client
      gameLogger.warn({ error: result.error }, 'Battle start error');
      emitGameError(socket, result.error, { event: 'start_battle', reason: 'rejected' });
    } else {
      const { lobby: updatedLobby } = result;

      gameLogger.info({ lobbyId: updatedLobby.id }, 'Battle started successfully');
      // Removed lobby_updated: battle_started event contains lobby

      // D-07: one round entry point resets votes, arms the voting timeout and,
      // through the battle seam, creates the first boss and initialises live
      // combat for ticket 0 (without it the boss never attacks and attack_boss
      // throws CombatNotActiveError). Runs before battle_started so the lobby on
      // the wire carries currentTimer and the combat-sized boss HP.
      let roundStarted = false;
      try {
        roundStarted = deps.estimationManager.beginRound(updatedLobby.id, 0);
      } catch (err) {
        gameLogger.error({ err, lobbyId: updatedLobby.id }, 'beginRound failed on start_battle');
      }
      if (!roundStarted) {
        // No armed round means no voting timeout: do not leave a battle nobody can finish.
        deps.estimationManager.handlePhaseChanged({ lobbyId: updatedLobby.id, newPhase: 'lobby' });
        updatedLobby.gamePhase = 'lobby';
        emitGameError(socket, "Couldn't start the battle. Please try again.", { event: 'start_battle', reason: 'internal' });
        return;
      }

      // Start the battle (synchronous - relies on socket.io event ordering)
      // Redacted although beginRound has just reset every vote (T-57-05):
      // secrecy must not hang on that ordering.
      deps.io
        .to(updatedLobby.id)
        .emit('battle_started', { lobby: redactLobbyForWire(updatedLobby), boss: updatedLobby.boss });
    }
  } else {
    gameLogger.warn('startBattle returned null/undefined');
  }
}

/** submit_score: a player casts a vote; the last vote triggers the reveal cascade. */
export function handleSubmitScore(socket: AppSocket, data: { score: VoteValue }, deps: EstimationHandlerDeps): void {
  const { score } = data;
  const playerId = socket.data.playerId;
  if (!playerId) return;

  // Track activity for host transfer selection
  deps.sessionManager.recordPlayerActivity(playerId);

  // castVote announces a first vote as estimation:vote_cast on the eventBus
  // (the ClientEventEmitter bridge sends the value-masked copy to the lobby) and
  // owns the reveal cascade when that vote completes the round.
  deps.estimationManager.castVote(playerId, score);
}

/** proceed_next_level: host starts the next ticket from the next_level phase. */
export function handleProceedNextLevel(socket: AppSocket, deps: EstimationHandlerDeps): void {
  try {
    const playerId = socket.data.playerId;
    const lobbyId = socket.data.lobbyId;
    if (!playerId || !lobbyId) return;

    const lobby = deps.sessionManager.getLobby(lobbyId);
    if (!lobby || !canPerform(lobby, playerId, 'run_round')) {
      emitGameError(socket, 'Only host can proceed to next level', { event: 'proceed_next_level', reason: 'not_host' });
      return;
    }

    if (lobby.gamePhase !== 'next_level') {
      emitGameError(socket, 'Can only proceed from next_level phase', { event: 'proceed_next_level', reason: 'wrong_phase' });
      return;
    }

    // Get next ticket
    // First uncompleted ticket (see ticketProgression.ts).
    const nextTicket = findNextLevelTicket(lobby);
    if (!nextTicket) {
      emitGameError(socket, 'No more tickets', { event: 'proceed_next_level', reason: 'rejected' });
      return;
    }

    // Reset game state for next round
    lobby.currentTicket = nextTicket;
    lobby.gamePhase = 'battle';

    // lobby.boss was pre-created for this ticket at ticket close (battle seam).
    const ticketIndex = (lobby.completedTickets?.length ?? 0);
    // D-07: beginRound resets votes, restarts the round clock (the consensus
    // ultimate scales with how fast the ticket was voted on), arms the guarded
    // voting timeout and re-initialises combat, re-sizing the boss HP to the
    // combat boss's before session:game_reset sends it to clients.
    let roundStarted = false;
    try {
      roundStarted = deps.estimationManager.beginRound(lobbyId, ticketIndex);
    } catch (err) {
      gameLogger.error({ err, lobbyId }, 'beginRound failed on proceed_next_level');
    }
    if (!roundStarted) {
      // No armed round means no voting timeout: put the lobby back so the host can retry.
      deps.estimationManager.handlePhaseChanged({ lobbyId, newPhase: 'next_level' });
      lobby.gamePhase = 'next_level';
      emitGameError(socket, "Couldn't start the next ticket. Please try again.", { event: 'proceed_next_level', reason: 'internal' });
      return;
    }

    deps.eventBus.emit('session:phase_changed', {
      lobbyId,
      oldPhase: 'next_level',
      newPhase: 'battle',
    });

    // Phase 42-02b row #11: lobby_updated -> session:game_reset.
    // Major state reset (new ticket + reset combat/estimation) — full
    // lobby payload is intentional here (mirrors system:full_state shape).
    deps.emitFineGrained(lobbyId, 'session:game_reset', { lobby });
    // Phase 42-02b Task 2 hook: explicit ticket-advanced signal so
    // BattleScreen remounts on the new currentTicket.
    if (lobby.currentTicket) {
      deps.emitFineGrained(lobbyId, 'session:ticket_advanced', { currentTicket: lobby.currentTicket });
    }
    gameLogger.info({ lobbyId, ticketId: nextTicket.id }, 'Proceed to next level');
  } catch (error) {
    emitGameError(socket, (error as Error).message, { event: 'proceed_next_level', reason: 'rejected' });
  }
}

/** Player-facing text for each force_reveal rejection (D-23). */
const FORCE_REVEAL_REJECTIONS = {
  not_in_lobby: 'Not in a lobby',
  not_in_battle: 'Votes can only be revealed during voting.',
  not_host: 'Only the host can reveal the votes.',
  no_votes: 'Nobody has voted yet. Wait for at least one vote.',
} as const;

/** force_reveal: host reveals votes before everyone has voted (at least one vote needed). */
export function handleForceReveal(socket: AppSocket, deps: EstimationHandlerDeps): void {
  const playerId = socket.data.playerId;
  if (!playerId) return;

  const result = deps.estimationManager.forceReveal(playerId);
  if (!result.ok) {
    emitGameError(socket, FORCE_REVEAL_REJECTIONS[result.reason], { event: 'force_reveal', reason: 'rejected' });
  }
}

// ---------------------------------------------------------------------------
// update_game_mode (Phase 56, D-13..D-16)
// ---------------------------------------------------------------------------

export const GAME_MODE_ERRORS = {
  locked: 'Mode can only be changed in the lobby.',
  forbidden: 'Only the host or a co-host can change the game mode.',
  failed: "Couldn't change the game mode. Try again.",
} as const;

export function handleUpdateGameMode(
  socket: AppSocket,
  data: { gameMode: GameMode },
  deps: {
    sessionManager: Pick<SessionManager, 'updateGameMode'>;
    combatManager: Pick<CombatManager, 'cleanupLobby'>;
    emitFineGrained: (lobbyId: string, event: keyof ServerToClientEvents, data: Record<string, unknown>) => void;
  },
): void {
  const playerId = socket.data.playerId;
  if (!playerId) {
    emitGameError(
      socket,
      { message: GAME_MODE_ERRORS.failed, code: 'game_mode_failed' },
      { event: 'update_game_mode', reason: 'not_in_lobby' },
    );
    return;
  }

  try {
    const { lobby, changed, clearedReadyIds } = deps.sessionManager.updateGameMode(playerId, data.gameMode);
    if (!changed) return;
    // Pitfall 2: wipe stale Battle combat when entering Simple.
    if (data.gameMode === 'simple') deps.combatManager.cleanupLobby(lobby.id);
    const changedByName = lobby.players.find((p) => p.id === playerId)?.name;
    deps.emitFineGrained(lobby.id, 'session:settings_updated', {
      gameMode: lobby.gameMode,
      ...(changedByName ? { changedByName } : {}),
    });
    for (const id of clearedReadyIds) {
      deps.emitFineGrained(lobby.id, 'session:player_ready_changed', { playerId: id, isReady: false });
    }
    gameLogger.info(
      { playerId, lobbyId: lobby.id, gameMode: lobby.gameMode, cleared: clearedReadyIds.length },
      'Game mode changed',
    );
  } catch (err) {
    if (err instanceof PlayerNotHostError) {
      emitGameError(
        socket,
        { message: GAME_MODE_ERRORS.forbidden, code: 'game_mode_forbidden' },
        { event: 'update_game_mode', reason: 'rejected' },
      );
    } else if (err instanceof SessionError && err.code === 'GAME_MODE_LOCKED') {
      emitGameError(
        socket,
        { message: GAME_MODE_ERRORS.locked, code: 'game_mode_locked' },
        { event: 'update_game_mode', reason: 'rejected' },
      );
    } else {
      socketLogger.error({ err, playerId }, 'update_game_mode failed');
      emitGameError(
        socket,
        { message: GAME_MODE_ERRORS.failed, code: 'game_mode_failed' },
        { event: 'update_game_mode', reason: 'internal' },
      );
    }
  }
}
