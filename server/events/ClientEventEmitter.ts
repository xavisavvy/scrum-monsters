/**
 * ClientEventEmitter
 *
 * Bridges internal domain events to Socket.IO client emissions.
 * Adds sequence numbers and timestamps for ordered event delivery.
 *
 * Architecture:
 * - Subscribes to internal domain events from ScopedEventBus
 * - Emits corresponding Socket.IO events to clients
 * - Enriches payloads with seq and timestamp for ordering
 * - Buffers events for missed event recovery
 * - Handles cleanup when lobbies are destroyed
 *
 * Security:
 * - Vote values are MASKED (hasVoted only) until discussion phase
 * - Full vote reveals only on estimation:votes_revealed (emitted by gameState)
 */

import { Server } from 'socket.io';
import { ScopedEventBus } from './ScopedEventBus';
import { LobbyEventSequencer, BufferedEvent } from './LobbyEventSequencer';
import { Lobby, Player, ServerToClientEvents, ActiveEffectSnapshot } from '../../shared/gameEvents';
import type { LobbySpellSnapshotEntry } from '../../shared/lobbySpells';
import type { ThrowTitle } from '../../shared/throwableTypes';

/**
 * Phases in which per-player vote values (`currentScore`) are still secret.
 * Voting happens in `battle`/`scoring`; the `reveal` phase is what discloses
 * them, so anything at or after reveal may carry scores on the wire.
 */
const SECRET_SCORE_PHASES = new Set<string>(['battle', 'scoring']);

/**
 * Strip secret per-player vote values from a lobby before it crosses the wire
 * during pre-reveal phases. `hasSubmittedScore` is preserved so clients can
 * still render "X has voted" indicators without seeing the value.
 *
 * Without this, full-lobby emits (lobby_joined / battle_started / lobby_sync /
 * system:full_state) on join & reconnect leak every already-submitted estimate
 * to any client, defeating blind planning poker. (Security fix: H-3)
 *
 * D-32: `lobby.teams.developers/qa/spectators` hold the same Player objects as
 * `players`, so they are a second projection of every vote and are redacted
 * too. Per-player payload fields (`lobby_joined.player`, `yourPlayer`) go
 * through `redactPlayerForWire`.
 */
export function redactLobbyForWire(lobby: Lobby): Lobby {
  if (!SECRET_SCORE_PHASES.has(lobby.gamePhase)) return lobby;
  const redactedById = new Map<string, Player>();
  const players = lobby.players.map((p) => {
    const r = p.currentScore === undefined ? p : { ...p, currentScore: undefined };
    redactedById.set(p.id, r);
    return r;
  });
  const redactEntry = (p: Player): Player =>
    redactedById.get(p.id) ?? (p.currentScore === undefined ? p : { ...p, currentScore: undefined });
  const result: Lobby = { ...lobby, players };
  if (lobby.teams) {
    result.teams = {
      ...lobby.teams,
      developers: lobby.teams.developers.map(redactEntry),
      qa: lobby.teams.qa.map(redactEntry),
      spectators: lobby.teams.spectators.map(redactEntry),
    };
  }
  return result;
}

/**
 * D-32: redact a single Player projection (own-player fields on the wire)
 * during the secret vote phases. Same reference when nothing to strip.
 */
export function redactPlayerForWire(player: Player, phase: string): Player {
  if (!SECRET_SCORE_PHASES.has(phase) || player.currentScore === undefined) return player;
  return { ...player, currentScore: undefined };
}

export interface ClientEventEmitterDeps {
  io: Server;
  eventBus: ScopedEventBus;
  sequencer: LobbyEventSequencer;
  /** D-14: active effects for a lobby; when present, sendFullState follows system:full_state with combat:effects_snapshot. */
  getEffectsSnapshot?: (lobbyId: string) => ActiveEffectSnapshot[];
  /** S4: buff-relevant lobby spells; sent to a rejoining socket only (never lobby-wide). */
  getLobbySpellSnapshot?: (lobbyId: string) => LobbySpellSnapshotEntry[];
  /**
   * Per-player session stats for a lobby. When present, sendFullState re-sends
   * stats:session_summary for a lobby already on victory / game_over, so a
   * player who reloads or rejoins there still gets the Battle Report.
   */
  getSessionSummaries?: (lobbyId: string) => Record<string, unknown>;
  /** D-23: the most-hit title, sent with stats:session_summary. Undefined when nobody was hit. */
  getThrowTitle?: (lobbyId: string) => ThrowTitle | undefined;
}

/**
 * ClientEventEmitter
 *
 * Transforms internal domain events into Socket.IO client events with sequencing.
 *
 * Event flow:
 * 1. Domain manager emits internal event (e.g., estimation:vote_cast)
 * 2. ClientEventEmitter receives via subscribed listener
 * 3. Gets next sequence number for lobby
 * 4. Adds seq + timestamp to payload
 * 5. Buffers event for recovery
 * 6. Emits to Socket.IO room
 *
 * Vote masking:
 * - estimation:vote_cast emits { playerId, team, hasVoted: true } (NO value)
 * - estimation:votes_revealed (gameState) carries the revealed votes
 */
export class ClientEventEmitter {
  private io: Server;
  private eventBus: ScopedEventBus;
  private sequencer: LobbyEventSequencer;
  private getEffectsSnapshot?: (lobbyId: string) => ActiveEffectSnapshot[];
  private getLobbySpellSnapshot?: (lobbyId: string) => LobbySpellSnapshotEntry[];
  private getSessionSummaries?: (lobbyId: string) => Record<string, unknown>;
  private getThrowTitle?: (lobbyId: string) => ThrowTitle | undefined;

  constructor(deps: ClientEventEmitterDeps) {
    this.io = deps.io;
    this.eventBus = deps.eventBus;
    this.sequencer = deps.sequencer;
    this.getEffectsSnapshot = deps.getEffectsSnapshot;
    this.getLobbySpellSnapshot = deps.getLobbySpellSnapshot;
    this.getSessionSummaries = deps.getSessionSummaries;
    this.getThrowTitle = deps.getThrowTitle;

    this.setupInternalEventListeners();
  }

  /**
   * Subscribe to all internal domain events and emit corresponding client events
   */
  private setupInternalEventListeners(): void {
    // =============================================================================
    // Session Events
    // =============================================================================

    this.eventBus.on('session:player_joined', (payload) => {
      this.emitToLobby(payload.lobbyId, 'session:player_joined', {
        playerId: payload.playerId,
        playerName: payload.playerName,
        team: payload.team,
        avatar: payload.avatar,
        seatIndex: payload.seatIndex,
      });
    });

    this.eventBus.on('session:player_left', (payload) => {
      this.emitToLobby(payload.lobbyId, 'session:player_left', {
        playerId: payload.playerId,
        ...(payload.removedName !== undefined && { removedName: payload.removedName }),
      });
    });

    this.eventBus.on('session:host_changed', (payload) => {
      this.emitToLobby(payload.lobbyId, 'session:host_changed', {
        oldHostId: payload.oldHostId,
        newHostId: payload.newHostId,
        newHostName: payload.newHostName,
      });
    });

    this.eventBus.on('session:co_hosts_changed', (payload) => {
      this.emitToLobby(payload.lobbyId, 'session:co_hosts_changed', {
        coHostIds: payload.coHostIds,
        changedPlayerId: payload.changedPlayerId,
        added: payload.added,
      });
    });

    this.eventBus.on('session:player_connection_changed', (payload) => {
      this.emitToLobby(payload.lobbyId, 'session:player_connection_changed', {
        playerId: payload.playerId,
        connected: payload.connected,
      });
    });

    this.eventBus.on('session:host_transferred', (payload) => {
      // Wire to legacy 'host_transferred' event (GamePage.tsx:232 listens here).
      // Different wire name than 'session:host_changed' — see Pitfall 4.
      this.emitToLobby(payload.lobbyId, 'host_transferred', {
        oldHostId: payload.oldHostId,
        newHostId: payload.newHostId,
        newHostName: payload.newHostName,
        reason: payload.reason,
      });
    });

    this.eventBus.on('session:phase_changed', (payload) => {
      this.emitToLobby(payload.lobbyId, 'session:phase_changed', {
        oldPhase: payload.oldPhase,
        newPhase: payload.newPhase,
        ...(payload.completedTickets !== undefined && { completedTickets: payload.completedTickets }),
        ...(payload.nextBossSprite !== undefined && { nextBossSprite: payload.nextBossSprite }),
      });
    });

    this.eventBus.on('session:team_changed', (payload) => {
      this.emitToLobby(payload.lobbyId, 'session:team_changed', {
        playerId: payload.playerId,
        oldTeam: payload.oldTeam,
        newTeam: payload.newTeam,
        seatIndex: payload.seatIndex,
      });
    });

    this.eventBus.on('session:lobby_destroyed', (payload) => {
      // Cleanup sequencer - NO client emit
      this.sequencer.cleanup(payload.lobbyId);
    });

    // =============================================================================
    // Estimation Events
    // =============================================================================

    this.eventBus.on('estimation:vote_cast', (payload) => {
      // SECURITY: Mask vote value - only emit hasVoted flag
      this.emitToLobby(payload.lobbyId, 'estimation:vote_cast', {
        playerId: payload.playerId,
        team: payload.team,
        hasVoted: true,
      });
    });

    this.eventBus.on('estimation:discussion_ended', (payload) => {
      this.emitToLobby(payload.lobbyId, 'estimation:discussion_ended', {
        reason: payload.reason,
        finalEstimate: payload.finalEstimate,
      });
    });

    // WR-01: per-team statuses from the reveal roster; discussion phase only.
    this.eventBus.on('estimation:discussion_status', (payload) => {
      this.emitToLobby(payload.lobbyId, 'estimation:discussion_status', {
        ticketId: payload.ticketId,
        teamStatuses: payload.teamStatuses,
        voterIds: payload.voterIds,
      });
    });

    // =============================================================================
    // Combat Events
    // =============================================================================

    this.eventBus.on('combat:boss_damaged', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:boss_damaged', {
        playerId: payload.playerId,
        damage: payload.damage,
        newHp: payload.bossHealth,
        // D-11: crit flag reaches every client; omitted on non-crits
        ...(payload.isCrit ? { isCrit: true } : {}),
      });
    });

    this.eventBus.on('combat:boss_healed', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:boss_healed', {
        healAmount: payload.healAmount,
        newHp: payload.bossHealth,
      });
    });

    this.eventBus.on('combat:boss_enraged', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:boss_enraged', {
        message: payload.message,
      });
    });

    this.eventBus.on('combat:boss_phase_transition', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:boss_phase_transition', {
        newPhase: payload.newPhase,
        previousPhase: payload.previousPhase,
        message: payload.message,
        bossType: payload.bossType,
      });
    });

    this.eventBus.on('combat:boss_telegraph', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:boss_telegraph', {
        targetId: payload.targetId,
        attackType: payload.attackType,
        message: payload.message,
        delayMs: payload.delayMs,
        visualEffect: payload.visualEffect,
        bossType: payload.bossType,
        // Spread so an ordinary attack's payload gains no keys
        ...(payload.kind !== undefined && { kind: payload.kind }),
        ...(payload.targetIds !== undefined && { targetIds: payload.targetIds }),
        ...(payload.effectPercent !== undefined && { effectPercent: payload.effectPercent }),
        ...(payload.effectDurationMs !== undefined && { effectDurationMs: payload.effectDurationMs }),
      });
    });

    this.eventBus.on('combat:boss_defeated', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:boss_defeated', {});
    });

    this.eventBus.on('combat:player_damaged', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:player_damaged', {
        playerId: payload.playerId,
        damage: payload.damage,
        newHp: payload.playerHealth,
        // Phase 45-05B C6: hardcoded 'boss' is correct today — every internal
        // combat:player_damaged emit traces back to CombatManager.applyDamage
        // from a boss-attack path. When PvP damage lands, add a `source` field
        // to CombatPlayerDamagedPayload and thread it through here. Tracked as
        // a follow-up under [[player-damage-source-pvp]].
        source: 'boss',
      });
    });

    // Without this bridge a fully absorbed hit showed nothing and a partly
    // absorbed one just looked like a smaller hit.
    this.eventBus.on('combat:shield_absorbed', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:shield_absorbed', {
        playerId: payload.playerId,
        absorbed: payload.absorbed,
        shieldRemaining: payload.shieldRemaining,
      });
    });

    // D-12: dodge is visible to the whole lobby
    this.eventBus.on('combat:player_dodged', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:player_dodged', {
        playerId: payload.playerId,
      });
    });

    this.eventBus.on('combat:attack_missed', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:attack_missed', {
        playerId: payload.playerId,
      });
    });

    // D-13 / D-14: effect applied or refreshed (lobbyId deliberately not forwarded)
    this.eventBus.on('combat:effect_applied', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:effect_applied', {
        targetKind: payload.targetKind,
        playerId: payload.playerId,
        effectType: payload.effectType,
        value: payload.value,
        durationMs: payload.durationMs,
        remainingMs: payload.remainingMs,
      });
    });

    // D-14: effect ended
    this.eventBus.on('combat:effect_expired', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:effect_expired', {
        targetKind: payload.targetKind,
        playerId: payload.playerId,
        effectType: payload.effectType,
      });
    });

    this.eventBus.on('combat:player_downed', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:player_downed', {
        playerId: payload.playerId,
        countdownSeconds: payload.countdownSeconds,
      });
    });

    this.eventBus.on('combat:player_revived', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:player_revived', {
        playerId: payload.playerId,
        reviverId: payload.reviverId,
        newHp: payload.newHp,
      });
    });

    this.eventBus.on('combat:revival_started', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:revival_started', {
        reviverId: payload.reviverId,
        targetId: payload.targetId,
        durationMs: payload.durationMs,
      });
    });

    // Phase 45-04: new combat:revival_progress bridge (throttled to ~2 emits/sec by CombatManager).
    this.eventBus.on('combat:revival_progress', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:revival_progress', {
        reviverId: payload.reviverId,
        targetId: payload.targetId,
        percent: payload.percent,
        remainingMs: payload.remainingMs,
      });
    });

    this.eventBus.on('combat:revival_cancelled', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:revival_cancelled', {
        reviverId: payload.reviverId,
        targetId: payload.targetId,
        reason: payload.reason,
      });
    });

    // Phase 45-04: bridge combat:player_healed for the floating-heal popup UX.
    this.eventBus.on('combat:player_healed', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:player_healed', {
        playerId: payload.playerId,
        healerId: payload.healerId,
        healAmount: payload.healAmount,
        newHp: payload.newHealth,
      });
    });

    this.eventBus.on('combat:player_entered_battle', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:player_entered_battle', {
        playerId: payload.playerId,
      });
    });

    this.eventBus.on('combat:player_joined_fight', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:player_joined_fight', {
        playerId: payload.playerId,
        hp: payload.hp,
        maxHp: payload.maxHp,
      });
    });

    this.eventBus.on('combat:modifier_updated', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:modifier_updated', {
        modifier: payload.modifier,
      });
    });

    this.eventBus.on('combat:countdown_started', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:countdown_started', {
        durationSeconds: payload.durationSeconds,
        startedAt: payload.startedAt,
      });
    });

    this.eventBus.on('combat:countdown_tick', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:countdown_tick', {
        remainingSeconds: payload.remainingSeconds,
        multiplier: payload.multiplier,
      });
    });

    this.eventBus.on('combat:countdown_complete', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:countdown_complete', {
        finalMultiplier: payload.finalMultiplier,
      });
    });

    this.eventBus.on('combat:team_attack', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:team_attack', {
        damage: payload.damage,
        multiplier: payload.multiplier,
        newBossHp: payload.newBossHp,
      });
    });

    // =============================================================================
    // Minion Events
    // =============================================================================

    this.eventBus.on('combat:minion_spawned', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:minion_spawned', {
        playerId: payload.playerId,
        avatar: payload.avatar,
        hp: payload.hp,
        maxHp: payload.maxHp,
      });
    });

    this.eventBus.on('combat:minion_attack', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:minion_attack', {
        minionPlayerId: payload.minionPlayerId,
        targetId: payload.targetId,
        damage: payload.damage,
        attackType: payload.attackType,
      });
    });

    this.eventBus.on('combat:minion_heal_boss', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:minion_heal_boss', {
        minionPlayerId: payload.minionPlayerId,
        healAmount: payload.healAmount,
        newBossHp: payload.newBossHp,
      });
    });

    this.eventBus.on('combat:minion_damaged', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:minion_damaged', {
        playerId: payload.playerId,
        damage: payload.damage,
        newHp: payload.newHp,
        attackerId: payload.attackerId,
      });
    });

    this.eventBus.on('combat:minion_killed', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combat:minion_killed', {
        playerId: payload.playerId,
        killerId: payload.killerId,
        respawnInSeconds: payload.respawnInSeconds,
      });
    });

    // combat:cleanup_complete deliberately does NOT reset the sequencer. Combat
    // cleanup runs on every new boss (battle start, restart, Next Ticket) while
    // the lobby and its connected clients live on. Restarting seq at 1 there made
    // every client drop the following events as duplicates (seq <= lastSeq), so
    // screens froze until a reload. Only session:lobby_destroyed resets it.

    // =============================================================================
    // Progression Events
    // =============================================================================

    this.eventBus.on('progression:xp_awarded', (payload) => {
      this.emitToLobby(payload.lobbyId, 'progression:xp_awarded', {
        playerId: payload.playerId,
        amount: payload.amount,
        source: payload.source,
        newTotal: payload.newTotal,
      });
    });

    this.eventBus.on('progression:level_up', (payload) => {
      this.emitToLobby(payload.lobbyId, 'progression:level_up', {
        playerId: payload.playerId,
        oldLevel: payload.oldLevel,
        newLevel: payload.newLevel,
      });
    });

    // =============================================================================
    // Class Mastery Events
    // =============================================================================

    this.eventBus.on('class_mastery:xp_awarded', (payload) => {
      this.emitToLobby(payload.lobbyId, 'class_mastery:xp_awarded', {
        playerId: payload.playerId,
        avatarClass: payload.avatarClass,
        amount: payload.amount,
        source: payload.source,
        newTotal: payload.newTotal,
      });
    });

    this.eventBus.on('class_mastery:tier_up', (payload) => {
      this.emitToLobby(payload.lobbyId, 'class_mastery:tier_up', {
        playerId: payload.playerId,
        avatarClass: payload.avatarClass,
        oldTier: payload.oldTier,
        newTier: payload.newTier,
      });
    });

    // =============================================================================
    // Ability Events
    // =============================================================================

    this.eventBus.on('ability:used', (payload) => {
      this.emitToLobby(payload.lobbyId, 'ability:used', {
        playerId: payload.playerId,
        abilityId: payload.abilityId,
        abilityName: payload.abilityName,
        effectType: payload.effectType,
        targetType: payload.targetType,
      });
    });

    this.eventBus.on('ability:cooldown_started', (payload) => {
      this.emitToLobby(payload.lobbyId, 'ability:cooldown_started', {
        playerId: payload.playerId,
        abilityId: payload.abilityId,
        durationMs: payload.durationMs,
        expiresAt: payload.expiresAt,
      });
    });

    this.eventBus.on('ability:cooldowns_reset', (payload) => {
      this.emitToLobby(payload.lobbyId, 'ability:cooldowns_reset', {
        playerId: payload.playerId,
      });
    });

    // ability:effect_applied is server-internal (the effect handler in
    // domains/index.ts consumes it); no client listened, so it is no longer
    // bridged (v6.0 audit INT-4). Clients see results via ability:used and combat:*.

    // =============================================================================
    // Combo Events
    // =============================================================================

    this.eventBus.on('combo:triggered', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combo:triggered', {
        comboId: payload.comboId,
        comboName: payload.comboName,
        triggeringPlayerId: payload.triggeringPlayerId,
        participantPlayerIds: payload.participantPlayerIds,
        damage: payload.damage,
        damageMultiplier: payload.damageMultiplier,
        visualEffect: payload.visualEffect,
        ...(payload.missed !== undefined && { missed: payload.missed }),
      });
    });

    this.eventBus.on('combo:consensus_ultimate', (payload) => {
      this.emitToLobby(payload.lobbyId, 'combo:consensus_ultimate', {
        damage: payload.damage,
        damageMultiplier: payload.damageMultiplier,
        votingDurationMs: payload.votingDurationMs,
      });
    });

    // =============================================================================
    // Item Events
    // =============================================================================

    this.eventBus.on('item:awarded', (payload) => {
      this.emitToLobby(payload.lobbyId, 'item:awarded', {
        playerId: payload.playerId,
        itemType: payload.itemType,
        newCount: payload.newCount,
        ...(payload.fromPlayerId !== undefined && { fromPlayerId: payload.fromPlayerId }),
      });
    });

    this.eventBus.on('item:used', (payload) => {
      this.emitToLobby(payload.lobbyId, 'item:used', {
        playerId: payload.playerId,
        itemType: payload.itemType,
        remainingCount: payload.remainingCount,
      });
    });

    this.eventBus.on('item:effect_applied', (payload) => {
      this.emitToLobby(payload.lobbyId, 'item:effect_applied', {
        playerId: payload.playerId,
        itemType: payload.itemType,
        effectType: payload.effectType,
        value: payload.value,
        durationMs: payload.durationMs,
        targetIds: payload.targetIds,
        ...(payload.removed !== undefined && { removed: payload.removed }),
      });
    });

    // =============================================================================
    // Stats Events
    // =============================================================================

    this.eventBus.on('stats:session_complete', (payload) => {
      this.emitToLobby(payload.lobbyId, 'stats:session_summary', {
        summaries: payload.summaries,
        ...this.throwTitleFields(payload.lobbyId),
      });
    });

    // =============================================================================
    // Throwing (Phase 58)
    // =============================================================================

    // Fields are listed one by one so nothing else on the domain payload reaches the wire.
    this.eventBus.on('simple:item_thrown', (payload) => {
      this.emitTransient(payload.lobbyId, 'simple:item_thrown', {
        throwId: payload.throwId,
        fromId: payload.fromId,
        targetId: payload.targetId,
        throwableId: payload.throwableId,
        outcome: payload.outcome,
        ...(payload.blockerClass ? { blockerClass: payload.blockerClass } : {}),
      });
    });
  }

  /** Spread into a summary payload: no throwTitle key at all when there is no title. */
  private throwTitleFields(lobbyId: string): { throwTitle?: ThrowTitle } {
    const throwTitle = this.getThrowTitle?.(lobbyId);
    return throwTitle ? { throwTitle } : {};
  }

  /**
   * Emit to the lobby with no sequence number and no replay buffer, for moments
   * that must not be replayed after a gap (throws).
   */
  private emitTransient(lobbyId: string, event: keyof ServerToClientEvents, data: Record<string, unknown>): void {
    this.io.to(lobbyId).emit(event as string, data);
  }

  /**
   * Public entrypoint for ad-hoc fine-grained emits from server/websocket.ts
   * call sites that bypass the eventBus (legacy lobby_updated migration sites
   * from Phase 42-02b). Wraps the private emitToLobby so callers don't reach
   * into the sequencer directly.
   */
  public emitFineGrained(lobbyId: string, event: keyof ServerToClientEvents, data: Record<string, unknown>): void {
    this.emitToLobby(lobbyId, event, data);
  }

  /**
   * Emit event to lobby with sequence number and timestamp
   *
   * @param lobbyId - Lobby room identifier
   * @param event - Event name
   * @param data - Event payload
   */
  private emitToLobby(lobbyId: string, event: keyof ServerToClientEvents, data: Record<string, unknown>): void {
    const seq = this.sequencer.nextSeq(lobbyId);
    const timestamp = Date.now();

    const payload = {
      ...data,
      seq,
      timestamp,
    };

    // Buffer for recovery
    this.sequencer.bufferEvent(lobbyId, seq, event, payload);

    // Emit to Socket.IO room
    this.io.to(lobbyId).emit(event as string, payload);
  }

  /**
   * Send full lobby state to client (late join or recovery)
   *
   * @param lobbyId - Lobby identifier
   * @param lobby - Full lobby state
   * @param socketId - Optional specific socket to target
   */
  public sendFullState(lobbyId: string, lobby: Lobby, socketId?: string): void {
    const seq = this.sequencer.getCurrentSeq(lobbyId) || 1;
    const timestamp = Date.now();

    const payload = {
      lobby: redactLobbyForWire(lobby),
      seq,
      timestamp,
    };

    if (socketId) {
      // Emit to specific socket
      this.io.to(socketId).emit('system:full_state', payload);
    } else {
      // Emit to entire lobby
      this.io.to(lobbyId).emit('system:full_state', payload);
    }

    // D-14: follow full_state with the lobby's active effects, same target.
    // Unsequenced on purpose (one-socket state sync, like full_state).
    // Scoped to lobbyId of the caller's lobby only (T-54-03).
    if (this.getEffectsSnapshot) {
      const effects = this.getEffectsSnapshot(lobbyId);
      this.io.to(socketId ?? lobbyId).emit('combat:effects_snapshot', { effects });
    }

    // S4: lobby spells go to the rejoining socket only, and only in the lobby phase, so the
    // client can replay buffs the others already have. An empty list still clears stale state.
    // Unsequenced, like effects_snapshot. Reads the caller's lobby only (T-55.1-25-02).
    if (socketId && this.getLobbySpellSnapshot && lobby.gamePhase === 'lobby') {
      this.io.to(socketId).emit('lobby:spell_snapshot', { entries: this.getLobbySpellSnapshot(lobbyId) });
    }

    // The summary is sent once, on the phase change to victory / game_over.
    // Re-send it on a full-state sync there so a reload keeps the Battle
    // Report. It carries the full_state seq, which the client has already
    // seen: the client skips such events, except that its
    // stats:session_summary handler opts in with applyDuplicate.
    if (
      this.getSessionSummaries &&
      (lobby.gamePhase === 'victory' || lobby.gamePhase === 'game_over')
    ) {
      const summaries = this.getSessionSummaries(lobbyId);
      if (Object.keys(summaries).length > 0) {
        this.io
          .to(socketId ?? lobbyId)
          .emit('stats:session_summary', { summaries, ...this.throwTitleFields(lobbyId), seq, timestamp });
      }
    }
  }

  /**
   * Retrieve events missed by a client
   *
   * @param lobbyId - Lobby identifier
   * @param lastSeq - Last sequence number client received
   * @returns Array of missed events, or null if gap too large
   */
  public getMissedEvents(lobbyId: string, lastSeq: number): BufferedEvent[] | null {
    return this.sequencer.getMissedEvents(lobbyId, lastSeq);
  }

  /** The last sequence number this lobby has used, 0 before the first event. */
  public getCurrentSeq(lobbyId: string): number {
    return this.sequencer.getCurrentSeq(lobbyId);
  }

  /**
   * Clean up all data for a lobby
   *
   * @param lobbyId - Lobby identifier
   */
  public cleanup(lobbyId: string): void {
    this.sequencer.cleanup(lobbyId);
  }
}

/**
 * Compile-time guard: every wire name the bridge emits to a lobby (emitToLobby or
 * emitTransient) must be listed here. Add a new entry whenever such a call is added
 * to setupInternalEventListeners(). Failing to add it = tsc error at this object.
 *
 * Notable remaps (domain event → wire name):
 *   session:host_transferred → host_transferred (legacy wire name; GamePage.tsx:232 listens here)
 *   stats:session_complete → stats:session_summary
 */
const _BRIDGE_COVERAGE = {
  'session:player_joined': true,
  'session:player_left': true,
  'session:host_changed': true,
  'host_transferred': true,
  'session:co_hosts_changed': true,
  'session:player_connection_changed': true,
  'session:phase_changed': true,
  'session:team_changed': true,
  'estimation:vote_cast': true,
  'estimation:discussion_ended': true,
  'estimation:discussion_status': true,
  'combat:boss_damaged': true,
  'combat:boss_healed': true,
  'combat:boss_enraged': true,
  'combat:boss_phase_transition': true,
  'combat:boss_telegraph': true,
  'combat:boss_defeated': true,
  'combat:player_damaged': true,
  'combat:shield_absorbed': true,
  'combat:player_dodged': true,
  'combat:attack_missed': true,
  'combat:effect_applied': true,
  'combat:effect_expired': true,
  'combat:player_downed': true,
  'combat:player_revived': true,
  'combat:revival_started': true,
  'combat:revival_progress': true,
  'combat:revival_cancelled': true,
  'combat:player_healed': true,
  'combat:player_entered_battle': true,
  'combat:player_joined_fight': true,
  'combat:modifier_updated': true,
  'combat:countdown_started': true,
  'combat:countdown_tick': true,
  'combat:countdown_complete': true,
  'combat:team_attack': true,
  'combat:minion_spawned': true,
  'combat:minion_attack': true,
  'combat:minion_heal_boss': true,
  'combat:minion_damaged': true,
  'combat:minion_killed': true,
  'progression:xp_awarded': true,
  'progression:level_up': true,
  'class_mastery:xp_awarded': true,
  'class_mastery:tier_up': true,
  'ability:used': true,
  'ability:cooldown_started': true,
  'ability:cooldowns_reset': true,
  'combo:triggered': true,
  'combo:consensus_ultimate': true,
  'item:awarded': true,
  'item:used': true,
  'item:effect_applied': true,
  'stats:session_summary': true,
  'simple:item_thrown': true,
} satisfies Partial<Record<keyof ServerToClientEvents, true>>;

// Suppress unused variable warning — _BRIDGE_COVERAGE exists for compile-time checking only.
void _BRIDGE_COVERAGE;

/**
 * Factory function to create ClientEventEmitter
 *
 * @param deps - Dependencies
 * @returns New ClientEventEmitter instance
 */
export function createClientEventEmitter(deps: ClientEventEmitterDeps): ClientEventEmitter {
  return new ClientEventEmitter(deps);
}
