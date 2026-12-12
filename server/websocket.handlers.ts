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
import { redactLobbyForWire } from './events/ClientEventEmitter.js';
import { recordLobbyCreated, updateWebsocketMetrics } from './metrics.js';
import type { SessionManager } from './domains/SessionManager.js';
import type { ProgressionManager } from './domains/ProgressionManager.js';
import type { ClassMasteryManager } from './domains/ClassMasteryManager.js';
import type { CombatManager } from './domains/CombatManager.js';
import type { ScopedEventBus } from './events/index.js';
import { findNextLevelTicket } from './ticketProgression.js';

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
  activeConnections: { value: number };
  disconnectReasons: Map<string, number>;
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
    const inviteLink = `${host}/join/${lobby.id}`;

    // Store player-socket mapping
    socket.data.playerId = lobby.hostId;
    socket.data.lobbyId = lobby.id;

    // Join socket room
    socket.join(lobby.id);

    // Generate reconnect token for the host
    const reconnectToken = deps.sessionManager.generateReconnectToken(lobby.hostId, lobby.id, hostName);

    socket.emit('lobby_created', { lobby, inviteLink });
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
      socket.emit('game_error', { message: (error as Error).message });
    } else {
      socket.emit('game_error', { message: 'Failed to create lobby' });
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
      const wireSync = { ...lobbySync, lobby: redactLobbyForWire(lobbySync.lobby) };
      socket.emit('lobby_sync', wireSync);
      socket.emit('reconnect_response', { ...response, lobbySync: wireSync });

      // Reinitialize fine-grained event sequence for reconnected player
      const emitter = getClientEventEmitter();
      emitter.sendFullState(lobbyId, lobbySync.lobby, socket.id);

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
  invalid_estimate: 'Pick one of the values your team voted for.',
  not_on_deck: 'Pick a value from the estimation deck.',
} as const;

/**
 * finalize_estimate: the host closes a discussion with one of the voted values
 * (or, when nobody gave a number, any value on the deck).
 * Goes through gameState, which owns the live discussion. (It used to go
 * through the old EstimationManager, which live play never fed, so finalizing
 * always failed with "No active estimation".)
 */
export function handleFinalizeEstimate(
  socket: AppSocket,
  data: { estimate: number },
  deps: { gameState: Pick<GameStateManager, 'hostFinalizeEstimate'> },
): void {
  const playerId = socket.data.playerId;
  const lobbyId = socket.data.lobbyId;
  if (!playerId || !lobbyId) {
    socket.emit('game_error', { message: 'Not in a lobby' });
    return;
  }

  try {
    const result = deps.gameState.hostFinalizeEstimate(lobbyId, playerId, data.estimate);
    if (!result.ok) {
      socket.emit('game_error', { message: FINALIZE_REJECTIONS[result.reason] });
      return;
    }
    socketLogger.info({ lobbyId, estimate: data.estimate }, 'Host finalized estimate');
  } catch (err) {
    socketLogger.error({ err, lobbyId, playerId }, 'finalize_estimate failed');
    socket.emit('game_error', { message: "Couldn't finalize the estimate. Please try again." });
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
    socket.emit('game_error', { message: 'Cannot start revival' });
  }
}

// ---------------------------------------------------------------------------
// Estimation round handlers (Phase 53-01)
// Moved verbatim out of setupWebSocket so tests can call them without a live
// Socket.IO server. Behavior is unchanged; dependencies are explicit.
// ---------------------------------------------------------------------------

export interface EstimationHandlerDeps {
  gameState: Pick<GameStateManager, 'startBattle' | 'initializeCombatForCurrentTicket' | 'submitScore' | 'revealScores' | 'forceRevealScores'>;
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
  const player = lobby.players.find(p => p.id === playerId);
  if (!player?.isHost) {
    socketLogger.debug({ playerId }, 'Player is not host, cannot start battle');
    socket.emit('game_error', { message: 'Only the host can start the battle' });
    return;
  }

  // Check if there are tickets
  if (!lobby.tickets || lobby.tickets.length === 0) {
    socketLogger.debug({ lobbyId: lobby.id }, 'No tickets in lobby');
    socket.emit('game_error', { message: 'Add at least one ticket before starting' });
    return;
  }

  // Check if there's at least one non-spectator player
  const activeVoters = lobby.players.filter(p => p.team !== 'spectators');
  if (activeVoters.length === 0) {
    socketLogger.debug({ lobbyId: lobby.id }, 'No active voters in lobby');
    socket.emit('game_error', { message: 'At least one player must be on a voting team' });
    return;
  }

  gameLogger.info({ lobbyId: lobby.id, ticketCount: lobby.tickets.length }, 'Starting battle');
  const result = deps.gameState.startBattle(playerId, lobby.tickets);
  if (result) {
    if ('error' in result) {
      // Send error message to the client
      gameLogger.warn({ error: result.error }, 'Battle start error');
      socket.emit('game_error', { message: result.error });
    } else {
      const { lobby: updatedLobby, boss } = result;

      gameLogger.info({ lobbyId: updatedLobby.id }, 'Battle started successfully');
      // Removed lobby_updated: battle_started event contains lobby

      // Initialize live combat for the FIRST ticket — mirrors the next_level
      // transition (~L1195 below). Without this, CombatManager has no combat
      // state for ticket 1, so the boss never attacks and attack_boss throws
      // CombatNotActiveError (boss inert, players un-downable). CombatManager is
      // the single boss-HP truth (see deps.gameState.attackBoss); this also copies the
      // combat boss's HP onto `boss` before battle_started sends it to clients.
      // ticketIndex 0 = first ticket.
      deps.gameState.initializeCombatForCurrentTicket(updatedLobby.id, 0);

      // Start the battle (synchronous - relies on socket.io event ordering)
      deps.io.to(updatedLobby.id).emit('battle_started', { lobby: updatedLobby, boss });
    }
  } else {
    gameLogger.warn('startBattle returned null/undefined');
  }
}

/** submit_score: a player casts a vote; the last vote triggers the reveal cascade. */
export function handleSubmitScore(socket: AppSocket, data: { score: number | '?' }, deps: EstimationHandlerDeps): void {
  const { score } = data;
  const playerId = socket.data.playerId;
  if (!playerId) return;

  // Track activity for host transfer selection
  deps.sessionManager.recordPlayerActivity(playerId);

  // submitScore announces a first vote as estimation:vote_cast on the
  // eventBus; the ClientEventEmitter bridge sends the value-masked copy to
  // the lobby (vote indicators) and the domain managers react to it.
  const lobby = deps.gameState.submitScore(playerId, score);
  if (lobby) {
    // Check if all scores submitted and reveal
    if (lobby.gamePhase === 'reveal') {
      const result = deps.gameState.revealScores(lobby.id);
      if (result) {
        const { lobby: updatedLobby, teamScores, teamConsensus } = result;
        // Phase 45-03: legacy `scores_revealed` emit removed (no client listener).
        // Fine-grained estimation:votes_revealed per team below is canonical.
        // The client handler mirrors each player's currentScore into BOTH
        // players[] and teams[*]; Discussion.tsx renders the vote grid from
        // teams.developers/qa, so that mirror is what makes votes appear.
        if (updatedLobby.teams.developers.length > 0) {
          deps.emitFineGrained(lobby.id, 'estimation:votes_revealed', {
            votes: teamScores.developers,
            team: 'developers',
          });
        }
        if (updatedLobby.teams.qa.length > 0) {
          deps.emitFineGrained(lobby.id, 'estimation:votes_revealed', {
            votes: teamScores.qa,
            team: 'qa',
          });
        }
        // Phase 42-02b row #8: lobby_updated -> session:phase_changed.
        // revealScores() already advanced the phase to 'discussion', so this
        // emits a single battle->discussion transition (votes_revealed above
        // carries the per-player scores).
        deps.eventBus.emit('session:phase_changed', {
          lobbyId: lobby.id,
          oldPhase: 'battle',
          newPhase: updatedLobby.gamePhase,
        });

        // Check if teams agreed using same logic as gameState
        const devTeamExists = updatedLobby.teams.developers.length > 0;
        const qaTeamExists = updatedLobby.teams.qa.length > 0;

        let teamsAgree = false;
        if (devTeamExists && qaTeamExists) {
          teamsAgree = teamConsensus.developers.hasConsensus &&
                      teamConsensus.qa.hasConsensus &&
                      teamConsensus.developers.score === teamConsensus.qa.score;
        } else if (devTeamExists && !qaTeamExists) {
          teamsAgree = teamConsensus.developers.hasConsensus;
        } else if (!devTeamExists && qaTeamExists) {
          teamsAgree = teamConsensus.qa.hasConsensus;
        }

        if (teamsAgree && updatedLobby.boss?.defeated) {
          // Phase 45-03: legacy `boss_defeated` emit removed (no client listener).
          // combat:boss_defeated fires from CombatManager + session:phase_changed
          // covers the battle→victory transition.
        }
      }
    }
  }
}

/** proceed_next_level: host starts the next ticket from the next_level phase. */
export function handleProceedNextLevel(socket: AppSocket, deps: EstimationHandlerDeps): void {
  try {
    const playerId = socket.data.playerId;
    const lobbyId = socket.data.lobbyId;
    if (!playerId || !lobbyId) return;

    const lobby = deps.sessionManager.getLobby(lobbyId);
    if (!lobby || lobby.hostId !== playerId) {
      socket.emit('game_error', { message: 'Only host can proceed to next level' });
      return;
    }

    if (lobby.gamePhase !== 'next_level') {
      socket.emit('game_error', { message: 'Can only proceed from next_level phase' });
      return;
    }

    // Get next ticket
    // First uncompleted ticket (see ticketProgression.ts).
    const nextTicket = findNextLevelTicket(lobby);
    if (!nextTicket) {
      socket.emit('game_error', { message: 'No more tickets' });
      return;
    }

    // Reset game state for next round
    lobby.currentTicket = nextTicket;
    lobby.gamePhase = 'battle';
    // Restart the round clock: the consensus ultimate scales with how fast
    // this ticket was voted on (deps.gameState.revealScores sends it along).
    lobby.votingStartedAt = Date.now();

    // Reset combat state. lobby.boss was already recreated for this ticket in
    // deps.gameState.ts (full-consensus handler); this re-sizes its HP to the combat
    // boss's before session:game_reset sends it to clients.
    const ticketIndex = (lobby.completedTickets?.length ?? 0);
    deps.gameState.initializeCombatForCurrentTicket(lobbyId, ticketIndex);

    // Reset player scores
    for (const player of lobby.players) {
      player.hasSubmittedScore = false;
      player.currentScore = undefined;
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
    socket.emit('game_error', { message: (error as Error).message });
  }
}

/** force_reveal: host reveals votes before everyone has voted. */
export function handleForceReveal(socket: AppSocket, deps: EstimationHandlerDeps): void {
  const playerId = socket.data.playerId;
  if (!playerId) return;

  const result = deps.gameState.forceRevealScores(playerId);
  if (result) {
    const { lobby: updatedLobby, teamScores, teamConsensus } = result;
    // Emit per-team estimation:votes_revealed here so the Discussion screen
    // receives per-player scores when the host uses force-reveal.
    if (updatedLobby.teams.developers.length > 0) {
      deps.emitFineGrained(updatedLobby.id, 'estimation:votes_revealed', {
        votes: teamScores.developers,
        team: 'developers',
      });
    }
    if (updatedLobby.teams.qa.length > 0) {
      deps.emitFineGrained(updatedLobby.id, 'estimation:votes_revealed', {
        votes: teamScores.qa,
        team: 'qa',
      });
    }
    deps.eventBus.emit('session:phase_changed', {
      lobbyId: updatedLobby.id,
      oldPhase: 'battle',
      newPhase: updatedLobby.gamePhase,
    });
    
    // Check if teams agreed using same logic as gameState
    const devTeamExists = updatedLobby.teams.developers.length > 0;
    const qaTeamExists = updatedLobby.teams.qa.length > 0;
    
    let teamsAgree = false;
    if (devTeamExists && qaTeamExists) {
      teamsAgree = teamConsensus.developers.hasConsensus && 
                  teamConsensus.qa.hasConsensus &&
                  teamConsensus.developers.score === teamConsensus.qa.score;
    } else if (devTeamExists && !qaTeamExists) {
      teamsAgree = teamConsensus.developers.hasConsensus;
    } else if (!devTeamExists && qaTeamExists) {
      teamsAgree = teamConsensus.qa.hasConsensus;
    }
    
    if (teamsAgree && updatedLobby.boss?.defeated) {
      // Phase 45-03: legacy `boss_defeated` emit removed (no client listener).
      // combat:boss_defeated + session:phase_changed cover the transition.
    }
  }
}
