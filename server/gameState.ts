import type { VoteValue } from '../shared/voteValue.js';
import { Lobby, JiraTicket, TeamType, AvatarClass, RingAttack, RingAttackProjectile } from '../shared/gameEvents.js';
import { canPerform } from '../shared/permissions.js';
import { isSimpleMode } from '../shared/gameMode.js';
import { TeamStatsManager } from './teamStatsManager.js';
import { randomBytes, randomInt } from 'crypto';
import { cacheLobby, deleteCachedLobby, isRedisConnected } from './redis.js';
import { gameLogger } from './logger.js';
import type { Server as SocketIOServer } from 'socket.io';

// Phase 42-02b: emit fine-grained session:phase_changed via the shared eventBus
// when the voting timeout safety net auto-advances battle->reveal. Avoids the
// retired lobby_updated full-state push.
import { eventBus, combatManager, estimationManager, statsTracker, throwManager } from './domains/index.js';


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

export class GameStateManager {
  private lobbies: Map<string, Lobby> = new Map();
  private playerToLobby: Map<string, string> = new Map();
  private playerPerformanceMap: Map<string, Map<string, { estimationTime: number; score: VoteValue; team: TeamType }>> = new Map();
  private modifierIntervals = new Map<string, NodeJS.Timeout>(); // Track modifier intervals per lobby
  private io?: SocketIOServer;
  
  constructor(io?: SocketIOServer) {
    this.io = io;
    // Phase 50-02: revival lifecycle is owned by CombatManager. Phase 53: the
    // disconnect watchdog was deleted; SessionManager owns disconnect/reconnect.
  }

  private syncLobbyToCache(lobby: Lobby): void {
    if (isRedisConnected()) {
      cacheLobby(lobby.id, lobby).catch(() => {});
    }
  }

  private removeLobbyFromCache(lobbyId: string): void {
    if (isRedisConnected()) {
      deleteCachedLobby(lobbyId).catch(() => {});
    }
  }

  generateLobbyId(customId?: string): string {
    // If a custom ID is provided, validate and use it
    if (customId) {
      const normalized = customId.toLowerCase().replace(/[^a-z0-9-]/g, '-');
      // Check if lobby already exists
      if (this.lobbies.has(normalized.toUpperCase())) {
        // Return existing lobby ID if it exists
        return normalized.toUpperCase();
      }
      return normalized.toUpperCase();
    }
    // Otherwise, generate random 6-character ID
    return generateSecureLobbyCode();
  }

  // Battle Modifier System
  private getCurrentModifier(lobby: Lobby): number {
    if (!lobby.battleStartTime || lobby.gamePhase !== 'battle') {
      return 0;
    }
    const elapsedSeconds = Math.floor((Date.now() - lobby.battleStartTime) / 1000);
    return Math.floor(elapsedSeconds / 10); // Increases every 10 seconds
  }

  /**
   * Game over when every fighter is downed (or a ghost). CombatManager owns
   * player HP and down state, so its combat state decides; lobby.playerCombatStates
   * is only a projection of it. The lobby copy is read only when no combat is
   * running for the lobby.
   */
  private checkGameOver(lobby: Lobby): boolean {
    const combat = combatManager.getCombatState(lobby.id);
    if (combat) {
      if (combat.players.size === 0) return false;
      return [...combat.players.values()].every(p => p.isDowned || p.combatState === 'ghost');
    }

    // Game over if all developers and QA are downed
    const activePlayers = lobby.players.filter(p => p.team === 'developers' || p.team === 'qa');
    if (activePlayers.length === 0) return false;

    const allDowned = activePlayers.every(p => {
      const combatState = lobby.playerCombatStates[p.id];
      return combatState && combatState.isDowned;
    });

    return allDowned;
  }

  /** Move a battle into game_over once, announcing it on the eventBus. */
  private endBattleIfPartyDown(lobby: Lobby): boolean {
    if (isSimpleMode(lobby)) return false; // Phase 56: Simple has no combat, so no party wipe
    if (lobby.gamePhase !== 'battle' || !this.checkGameOver(lobby)) return false;
    const oldPhase = lobby.gamePhase;
    lobby.gamePhase = 'game_over';
    gameLogger.info({ lobbyId: lobby.id }, 'Game over - all developers/QA are downed');
    // Phase 45-03: replaces the legacy `game_over` socket emit at websocket.ts.
    // Client renders GameOverScreen off session:phase_changed.
    eventBus.emit('session:phase_changed', {
      lobbyId: lobby.id,
      oldPhase,
      newPhase: 'game_over',
    });
    return true;
  }

  /**
   * Copy a player's HP and down state from CombatManager into
   * lobby.playerCombatStates. The lobby copy feeds full-lobby snapshots,
   * reconnect restores and server-side target picking, so it has to follow
   * the combat state, which is the only place player HP changes.
   */
  syncPlayerCombatProjection(
    lobbyId: string,
    playerId: string,
    { reviveEndsAt, revivedBy }: { reviveEndsAt?: number; revivedBy?: string } = {},
  ): void {
    const lobby = this.lobbies.get(lobbyId);
    const combatPlayer = combatManager.getCombatState(lobbyId)?.players.get(playerId);
    if (!lobby || !combatPlayer) return;

    lobby.playerCombatStates ??= {};
    const previous = lobby.playerCombatStates[playerId];
    lobby.playerCombatStates[playerId] = {
      ...previous,
      hp: combatPlayer.hp,
      maxHp: combatPlayer.maxHp,
      isDowned: combatPlayer.isDowned,
      reviveEndsAt: combatPlayer.isDowned ? (reviveEndsAt ?? previous?.reviveEndsAt) : undefined,
      // Display copy of hasBeenRevived, so a reload still knows it.
      ...(revivedBy ? { revivedBy } : {}),
    };
  }

  /**
   * CombatManager downed a player (boss attack, projectile, spectator hit):
   * refresh the projection and end the battle if nobody is left standing.
   */
  handleCombatPlayerDowned(lobbyId: string, playerId: string, countdownSeconds: number): void {
    const lobby = this.lobbies.get(lobbyId);
    if (!lobby) return;
    this.syncPlayerCombatProjection(lobbyId, playerId, { reviveEndsAt: Date.now() + countdownSeconds * 1000 });
    this.endBattleIfPartyDown(lobby);
  }

  private updateTeamAssignments(lobby: Lobby): void {
    lobby.teams = {
      developers: lobby.players.filter(p => p.team === 'developers'),
      qa: lobby.players.filter(p => p.team === 'qa'),
      spectators: lobby.players.filter(p => p.team === 'spectators')
    };
  }

  getLobby(lobbyId: string): Lobby | null {
    return this.lobbies.get(lobbyId) || null;
  }

  /**
   * Number of active lobbies. Public accessor so callers (e.g. the /api/ws-health
   * endpoint) don't have to reach into the private `lobbies` map via an unsafe cast.
   * Mirrors SessionManager.getLobbyCount().
   */
  getLobbyCount(): number {
    return this.lobbies.size;
  }

  getLobbyByPlayerId(playerId: string): Lobby | null {
    const lobbyId = this.playerToLobby.get(playerId);
    if (!lobbyId) return null;
    return this.lobbies.get(lobbyId) || null;
  }

  /**
   * Sync player-lobby mapping from sessionManager
   * Call this after sessionManager.joinLobby() or sessionManager.createLobby()
   */
  syncPlayerToLobby(playerId: string, lobby: Lobby): void {
    // Always update reference (not conditional — covers reconnect-staleness)
    this.lobbies.set(lobby.id, lobby);
    // Register alias for the triggering player
    this.playerToLobby.set(playerId, lobby.id);
    // Register aliases for ALL other players in the lobby (covers reconnect-staleness)
    for (const player of lobby.players) {
      if (!this.playerToLobby.has(player.id)) {
        this.playerToLobby.set(player.id, lobby.id);
      }
    }
  }

  selectAvatar(playerId: string, avatarClass: AvatarClass): Lobby | null {
    const lobby = this.getLobbyByPlayerId(playerId);
    if (!lobby) return null;

    const player = lobby.players.find(p => p.id === playerId);
    if (!player) return null;

    player.avatar = avatarClass;
    player.avatarClass = avatarClass; // Keep both for compatibility

    return lobby;
  }

  assignTeam(assignerId: string, targetPlayerId: string, team: TeamType): Lobby | null {
    const lobby = this.getLobbyByPlayerId(assignerId);
    if (!lobby) return null;

    if (!canPerform(lobby, assignerId, 'manage_teams')) return null; // Host or co-host

    const targetPlayer = lobby.players.find(p => p.id === targetPlayerId);
    if (!targetPlayer) return null;

    targetPlayer.team = team;
    this.updateTeamAssignments(lobby);

    return lobby;
  }

  changeOwnTeam(playerId: string, team: TeamType): Lobby | null {
    const lobby = this.getLobbyByPlayerId(playerId);
    if (!lobby) return null;

    const player = lobby.players.find(p => p.id === playerId);
    if (!player) return null;

    player.team = team;
    this.updateTeamAssignments(lobby);

    return lobby;
  }

  addTicketsToLobby(playerId: string, tickets: JiraTicket[]): Lobby | null {
    const lobby = this.getLobbyByPlayerId(playerId);
    if (!lobby) return null;

    if (!canPerform(lobby, playerId, 'manage_tickets')) return null; // Host or co-host

    lobby.tickets.push(...tickets);
    return lobby;
  }

  removeTicketFromLobby(playerId: string, ticketId: string): Lobby | null {
    const lobby = this.getLobbyByPlayerId(playerId);
    if (!lobby) return null;

    if (!canPerform(lobby, playerId, 'manage_tickets')) return null; // Host or co-host

    lobby.tickets = lobby.tickets.filter(t => t.id !== ticketId);
    return lobby;
  }

  startBattle(playerId: string, tickets: JiraTicket[]): { lobby: Lobby } | { error: string } | null {
    const lobby = this.getLobbyByPlayerId(playerId);
    if (!lobby) return null;

    if (!canPerform(lobby, playerId, 'run_round')) return null;

    if (tickets.length === 0) return null;

    // start_battle is a lobby action: mid-game it would reset ticketIndex, recreate the
    // boss and wipe completedTickets.
    if (lobby.gamePhase !== 'lobby') {
      return { error: 'The battle can only be started from the lobby.' };
    }

    // Check if there's at least one developer OR one QA team member
    const hasActivePlayers = lobby.players.some(p => p.team === 'developers') || 
                           lobby.players.some(p => p.team === 'qa');
    if (!hasActivePlayers) {
      return { error: 'Cannot start battle: At least one Developer or QA team member is required to participate in estimation battles. Please assign players to active teams first.' };
    }

    // A new game: the end screens' session stats start from zero (lifetime
    // stats in storage are kept).
    statsTracker.resetSession(lobby.id);
    throwManager.resetSession(lobby.id);
    // returnToLobby keeps the last game's completedTickets; a new game must not
    // inherit them, or closeTicket's index arithmetic skips tickets and the end
    // screens count the old game. battle_started sends the reset lobby to clients.
    lobby.completedTickets = [];
    // A new game introduces each new boss again (D-15).
    lobby.seenBossIntros = [];
    delete lobby.bossIntro;

    // Initialize game state. The first boss is created by EstimationManager.beginRound
    // through the battle seam (bossFactory).
    lobby.gamePhase = 'battle';
    lobby.currentTicket = tickets[0];

    // battleModifier / battleStartTime are reset per ticket by the battle seam (onRoundBegin).

    // Reset player states for battle
    lobby.players.forEach(p => {
      // Votes are reset by EstimationManager.beginRound (D-07)
      // Reset combat states
      if (lobby.playerCombatStates[p.id]) {
        lobby.playerCombatStates[p.id].hp = lobby.playerCombatStates[p.id].maxHp;
        lobby.playerCombatStates[p.id].isDowned = false;
      }
    });

    return { lobby };
  }

  abandonQuest(playerId: string): Lobby | null {
    const lobby = this.getLobbyByPlayerId(playerId);
    if (!lobby) return null;

    if (!canPerform(lobby, playerId, 'end_game')) return null;

    // Reset to lobby state
    lobby.gamePhase = 'lobby';
    lobby.currentTicket = undefined;
    lobby.boss = undefined;
    delete lobby.bossIntro;
    lobby.completedTickets = [];

    // Reset all player states
    estimationManager.resetVotes(lobby.id);
    lobby.players.forEach(p => {
      if (lobby.playerCombatStates[p.id]) {
        lobby.playerCombatStates[p.id].hp = lobby.playerCombatStates[p.id].maxHp;
        lobby.playerCombatStates[p.id].isDowned = false;
      }
    });

    return lobby;
  }

  returnToLobby(playerId: string): Lobby | null {
    gameLogger.debug({ playerId }, 'returnToLobby called');
    const lobby = this.getLobbyByPlayerId(playerId);
    if (!lobby) {
      gameLogger.debug('No lobby found for player');
      return null;
    }

    if (!canPerform(lobby, playerId, 'end_game')) {
      gameLogger.debug('Player is not host, cannot return to lobby');
      return null;
    }

    gameLogger.debug({ gamePhase: lobby.gamePhase }, 'Current lobby phase');
    // Only allow return to lobby from victory or game_over phase
    if (lobby.gamePhase !== 'victory' && lobby.gamePhase !== 'game_over') {
      gameLogger.debug('Can only return to lobby from victory or game_over phase');
      return null;
    }

    // Return to lobby state but preserve completed objectives
    lobby.gamePhase = 'lobby';
    lobby.currentTicket = undefined;
    lobby.boss = undefined;
    delete lobby.bossIntro;
    // completedTickets stays until the next start_battle, which clears it.

    // Reset player states for next session
    estimationManager.resetVotes(lobby.id);
    lobby.players.forEach(p => {
      if (lobby.playerCombatStates[p.id]) {
        lobby.playerCombatStates[p.id].hp = lobby.playerCombatStates[p.id].maxHp;
        lobby.playerCombatStates[p.id].isDowned = false;
      }
    });

    return lobby;
  }

  attackPlayer(attackerId: string, targetId: string, _damage: number): { lobby: Lobby; targetHealth: number; gameOver?: boolean; modifier?: number } | null {
    const lobby = this.getLobbyByPlayerId(attackerId);
    if (!lobby || lobby.gamePhase !== 'battle') return null;

    const attacker = lobby.players.find(p => p.id === attackerId);
    const target = lobby.players.find(p => p.id === targetId);
    if (!attacker || !target) return null;

    // Only spectators can attack players (boss role)
    if (attacker.team !== 'spectators') return null;
    
    // Spectators can only attack developers/QA
    if (target.team === 'spectators') return null;

    // CombatManager owns player HP: the hit goes through its damage path
    // (shields, combat:player_damaged, down timer, revive).
    const combatTarget = combatManager.getCombatState(lobby.id)?.players.get(targetId);
    if (!combatTarget || combatTarget.isDowned) return null;

    // Get current modifier and calculate damage
    const modifier = this.getCurrentModifier(lobby);
    const actualDamage = 1 + modifier; // Spectator damage is 1 + modifier

    if (!combatManager.applySpectatorAttack(lobby.id, attackerId, targetId, actualDamage)) return null;
    this.syncPlayerCombatProjection(lobby.id, targetId);
    const projected = lobby.playerCombatStates[targetId];
    if (projected) projected.lastDamagedBy = attackerId;

    gameLogger.debug({ attackerName: attacker.name, targetName: target.name, damage: actualDamage, modifier }, 'Spectator attacked player');

    // The combat:player_downed listener may already have ended the battle.
    const gameOver = this.endBattleIfPartyDown(lobby) || (lobby.gamePhase as Lobby['gamePhase']) === 'game_over';
    return { lobby, targetHealth: combatTarget.hp, gameOver, modifier };
  }

  healParty(healerId: string): { lobby: Lobby; healedPlayers: Array<{ playerId: string; newHealth: number }> } | null {
    const lobby = this.getLobbyByPlayerId(healerId);
    if (!lobby || lobby.gamePhase !== 'battle') return null;

    const healer = lobby.players.find(p => p.id === healerId);
    if (!healer || healer.avatar !== 'cleric') return null; // Only clerics can heal party

    const healedPlayers: Array<{ playerId: string; newHealth: number }> = [];

    // Heal all players (developers and QA) for 50% of max HP
    for (const player of lobby.players) {
      if (player.team !== 'developers' && player.team !== 'qa') continue;

      const playerState = lobby.playerCombatStates[player.id];
      if (!playerState) continue;

      // Heal for 50% of max HP
      const healAmount = Math.floor(playerState.maxHp * 0.5);
      const oldHp = playerState.hp;
      playerState.hp = Math.min(playerState.maxHp, playerState.hp + healAmount);

      // If player was downed and healed, revive them
      if (playerState.isDowned && playerState.hp > 0) {
        playerState.isDowned = false;
        gameLogger.info({ healerName: healer.name, playerName: player.name }, 'Cleric revived player');
      }

      if (playerState.hp > oldHp) {
        healedPlayers.push({ playerId: player.id, newHealth: playerState.hp });
        // Phase 45-04: emit combat:player_healed per healed player so each
        // client can render a floating +N popup. Mirrors the per-player
        // shape of combat:player_damaged on the damage side.
        eventBus.emit('combat:player_healed', {
          lobbyId: lobby.id,
          playerId: player.id,
          healerId,
          healAmount: playerState.hp - oldHp,
          newHealth: playerState.hp,
        });
      }
    }

    gameLogger.info({ healerName: healer.name, healedCount: healedPlayers.length }, 'Cleric healed party');

    return { lobby, healedPlayers };
  }

  findNearestTarget(playerId: string): string | null {
    const lobby = this.getLobbyByPlayerId(playerId);
    if (!lobby) return null;

    const attackerPos = lobby.playerPositions[playerId];
    if (!attackerPos) return null;

    let nearestTarget: string | null = null;
    let nearestDistance = Infinity;

    // Find nearest non-spectator, non-downed player
    for (const player of lobby.players) {
      if (player.id === playerId || player.team === 'spectators') continue;
      
      const playerState = lobby.playerCombatStates[player.id];
      if (playerState?.isDowned) continue;

      const playerPos = lobby.playerPositions[player.id];
      if (!playerPos) continue;

      const distance = Math.sqrt(
        Math.pow(attackerPos.x - playerPos.x, 2) + 
        Math.pow(attackerPos.y - playerPos.y, 2)
      );

      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestTarget = player.id;
      }
    }

    return nearestTarget;
  }

  /**
   * A boss projectile hit, reported by the player it hit. Routed through
   * CombatManager, the single player-HP truth, so the hit is shield-absorbed,
   * broadcast as combat:player_damaged, and a player it downs gets the down
   * timer and can be revived. lobby.playerCombatStates is refreshed from it.
   */
  bossDamagePlayer(playerId: string, damage: number): { lobby: Lobby; targetHealth: number; gameOver?: boolean } | null {
    const lobby = this.getLobbyByPlayerId(playerId);
    if (!lobby || lobby.gamePhase !== 'battle') return null;

    const combatPlayer = combatManager.getCombatState(lobby.id)?.players.get(playerId);
    if (!combatPlayer || combatPlayer.isDowned) return null;
    // D-04: covers projectiles that were already in flight when the window opened.
    // D-15: nobody is hurt while the boss is being introduced.
    if (combatManager.isPhasedOut(lobby.id) || combatManager.isHeld(lobby.id)) return null;

    combatManager.applyDamageToPlayer(lobby.id, playerId, damage);
    this.syncPlayerCombatProjection(lobby.id, playerId);
    const projected = lobby.playerCombatStates[playerId];
    if (projected) projected.lastDamagedBy = 'boss';

    // The combat:player_downed listener may already have ended the battle.
    const gameOver = this.endBattleIfPartyDown(lobby) || (lobby.gamePhase as Lobby['gamePhase']) === 'game_over';
    return { lobby, targetHealth: combatPlayer.hp, gameOver };
  }

  addTickets(playerId: string, tickets: JiraTicket[]): Lobby | null {
    const lobby = this.getLobbyByPlayerId(playerId);
    if (!lobby) return null;

    if (!canPerform(lobby, playerId, 'manage_tickets')) return null;

    lobby.tickets.push(...tickets);
    return lobby;
  }

  removeTicket(playerId: string, ticketId: string): Lobby | null {
    const lobby = this.getLobbyByPlayerId(playerId);
    if (!lobby) return null;

    if (!canPerform(lobby, playerId, 'manage_tickets')) return null;

    lobby.tickets = lobby.tickets.filter(t => t.id !== ticketId);
    return lobby;
  }

  updatePlayerPosition(playerId: string, position: { x: number; y: number }): Lobby | null {
    const lobby = this.getLobbyByPlayerId(playerId);
    if (!lobby) return null;

    // Store position as percentages (0-100)
    lobby.playerPositions[playerId] = {
      x: Math.max(0, Math.min(100, position.x)),
      y: Math.max(0, Math.min(100, position.y))
    };

    return lobby;
  }

  setPlayerJumping(playerId: string, isJumping: boolean): Lobby | null {
    const lobby = this.getLobbyByPlayerId(playerId);
    if (!lobby) return null;

    const combatState = lobby.playerCombatStates[playerId];
    if (combatState) {
      combatState.isJumping = isJumping;
    }

    return lobby;
  }

  trackPlayerPerformance(playerId: string, performanceData: {
    estimationTime: number;
    score: VoteValue;
    team: TeamType;
    ticketId?: string;
  }): void {
    const lobbyId = this.playerToLobby.get(playerId);
    if (!lobbyId) return;

    if (!this.playerPerformanceMap.has(lobbyId)) {
      this.playerPerformanceMap.set(lobbyId, new Map());
    }

    const lobbyPerformance = this.playerPerformanceMap.get(lobbyId)!;
    lobbyPerformance.set(playerId, performanceData);
  }

  updateTeamCompetitionStats(lobby: Lobby): void {
    const lobbyPerformance = this.playerPerformanceMap.get(lobby.id);
    if (!lobbyPerformance || !lobby.teamCompetition) return;

    const performanceData = TeamStatsManager.calculatePerformanceData(lobby, lobbyPerformance);
    TeamStatsManager.updateTeamCompetitionStats(lobby, performanceData);

    // Clear performance data for this round
    this.playerPerformanceMap.delete(lobby.id);
  }

  attackBoss(playerId: string, _damage: number): { lobby: Lobby; bossHealth: number; ringAttack?: RingAttack | null; healedBoss?: boolean; modifier?: number } | null {
    const lobby = this.getLobbyByPlayerId(playerId);
    if (!lobby || !lobby.boss || lobby.gamePhase !== 'battle') return null;

    // Boss is already dead — no more attacks
    if (lobby.boss.defeated || lobby.boss.currentHealth <= 0) return null;

    const player = lobby.players.find(p => p.id === playerId);
    if (!player) return null;

    // Get current modifier
    const modifier = this.getCurrentModifier(lobby);
    lobby.battleModifier = modifier;

    // Calculate actual damage/heal based on team and modifier
    let actualDamage = 0;
    let healedBoss = false;

    if (player.team === 'spectators') {
      // Spectators heal the boss for 1 + modifier. CombatManager owns boss HP
      // and emits combat:boss_healed; lobby.boss.currentHealth is a projection.
      const { healAmount, newHp } = combatManager.applySpectatorHealToBoss(lobby.id, 1 + modifier);
      lobby.boss.currentHealth = newHp;
      healedBoss = healAmount > 0;
      gameLogger.debug({ playerName: player.name, healAmount, modifier }, 'Spectator healed boss');
    } else if (player.team === 'developers' || player.team === 'qa') {
      // Delegate to CombatManager — single boss-HP truth (MAINT-05).
      // CombatManager.applyBasicDamageToBoss owns the HP drain, the combat:boss_damaged emit,
      // and the checkPhaseTransition call. lobby.boss.currentHealth is a projection only.
      const { damage: actualDmg, newHp } = combatManager.applyBasicDamageToBoss(lobby.id, playerId);
      actualDamage = actualDmg;
      lobby.boss.currentHealth = newHp;  // projection only — CombatManager owns HP
      if (newHp <= 0) {
        lobby.boss.defeated = true;
      }
      gameLogger.debug({ team: player.team, playerName: player.name, damage: actualDamage, modifier }, 'Player dealt damage to boss');
    }

    // Boss defeat is handled above (newHp <= 0 guard); a heal can't defeat it.

    // Check if boss should perform ring attack (every ~10 attacks or when health is low)
    const shouldRingAttack = Math.random() < 0.15 || lobby.boss.currentHealth < lobby.boss.maxHealth * 0.3;
    let ringAttack = null;

    if (shouldRingAttack && lobby.boss.currentHealth > 0 && combatManager.canBossAttack(lobby.id)) {
      const now = Date.now();
      // Rate limit ring attacks to every 2 seconds
      if (!lobby.boss.lastRingAttack || now - lobby.boss.lastRingAttack > 2000) {
        lobby.boss.lastRingAttack = now;
        ringAttack = this.createRingAttack(lobby);
      }
    }

    return {
      lobby,
      bossHealth: lobby.boss.currentHealth,
      ringAttack,
      healedBoss,
      modifier
    };
  }

  private createRingAttack(lobby: Lobby): RingAttack | null {
    // Get all active (non-downed) non-spectator players
    const targets = lobby.players
      .filter(p => p.team !== 'spectators' && !lobby.playerCombatStates[p.id]?.isDowned)
      .map(p => ({
        playerId: p.id,
        position: lobby.playerPositions[p.id] || { x: 50, y: 80 }
      }));

    if (targets.length === 0) return null;

    // Create 6 projectiles in a ring pattern around each player
    const projectiles: RingAttackProjectile[] = [];
    const projectileCount = 6;

    targets.forEach(target => {
      for (let i = 0; i < projectileCount; i++) {
        const angle = (i / projectileCount) * 2 * Math.PI;
        const radius = 5 + Math.random() * 3; // 5-8% radius
        
        const targetX = target.position.x + Math.cos(angle) * radius;
        const targetY = target.position.y + Math.sin(angle) * radius;
        
        projectiles.push({
          id: generateSecureId(),
          startX: 50, // Boss center
          startY: 40, // Boss center
          targetX: Math.max(5, Math.min(95, targetX)), // Keep within bounds
          targetY: Math.max(5, Math.min(95, targetY)), // Keep within bounds
          progress: 0,
          emoji: '💥'
        });
      }
    });

    return {
      type: 'ring',
      projectiles,
      targetCount: targets.length
    };
  }

  // Phase 50-02: startRevive, cancelRevive, tickRevive deleted here.
  // Revival now flows through CombatManager.startRevival/cancelRevival (Task 3).
}

export const gameState = new GameStateManager();

// Keep the live lobbies' player-HP projection in step with CombatManager, and
// end a battle when CombatManager downs the last fighter (boss attacks included).
eventBus.on('combat:player_damaged', ({ lobbyId, playerId }) => {
  gameState.syncPlayerCombatProjection(lobbyId, playerId);
});
eventBus.on('combat:player_healed', ({ lobbyId, playerId }) => {
  gameState.syncPlayerCombatProjection(lobbyId, playerId);
});
eventBus.on('combat:player_revived', ({ lobbyId, playerId, reviverId }) => {
  gameState.syncPlayerCombatProjection(lobbyId, playerId, { revivedBy: reviverId });
});
eventBus.on('combat:player_downed', ({ lobbyId, playerId, countdownSeconds }) => {
  gameState.handleCombatPlayerDowned(lobbyId, playerId, countdownSeconds);
});
// Any kill (ability, combo, bonus hit), not only a basic attack, marks the lobby.boss
// projection defeated, so attackBoss's dead-boss guard sees it (review CR-02).
eventBus.on('combat:boss_defeated', ({ lobbyId }) => {
  const lobby = gameState.getLobby(lobbyId);
  // Battle phase only: after ticket close lobby.boss may already be the next ticket's boss.
  if (lobby?.boss && lobby.gamePhase === 'battle') {
    lobby.boss.currentHealth = 0;
    lobby.boss.defeated = true;
  }
});

// Ticket close (EstimationManager.closeTicket) announces discussion_ended; this keeps
// the team competition stats update it used to trigger inline. Provable no-op today:
// playerPerformanceMap is only filled by trackPlayerPerformance, which only the
// unimported server/socketHandlers.ts calls. Left for Phase 62 with that dead code.
eventBus.on('estimation:discussion_ended', ({ lobbyId }) => {
  const lobby = gameState.getLobby(lobbyId);
  if (lobby) gameState.updateTeamCompetitionStats(lobby);
});

// Method to set the io instance after it's created
export function setGameStateIO(io: SocketIOServer) {
  (gameState as unknown as { io: SocketIOServer }).io = io;
}