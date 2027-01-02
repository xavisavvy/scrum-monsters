import type { VoteValue } from '@shared/voteValue';
import { Socket } from 'socket.io-client';
import { useEventSync } from '../stores/useEventSync';
import { useGameState, BOSS_EFFECT_KEY } from '../stores/useGameState';
import { useAudio } from '../stores/useAudio';
import { useItemStore } from '../stores/useItemStore';
import { useAbilities } from '../stores/useAbilities';
import { Lobby, Player, Boss, TeamType, AvatarClass, GamePhase, JiraTicket, TimerSettings, JiraSettings, EstimationSettings, ServerToClientEvents, ClientToServerEvents } from '@shared/gameEvents';
import { registerSyncedLobbyHandler, registerSyncedHandler, teardownSyncedHandlers } from './eventHandlerUtils';
import { confirmGameMode } from '../utils/gameModeRequest';
import { getGameMode } from '@shared/gameMode';
import { deliverSpellSnapshot } from '../lobby/spellSnapshotBuffer';
import { useThrowStore } from '@/components/game/simple/table/throwStore';
import { preloadBossArt } from '../bossAssets';
import { showNudge } from '../nudgeAlert';

// Phase 45-05: typed socket so payload shapes are inferred from the
// ServerToClientEvents map; removes the per-file no-explicit-any override.
export type TypedClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/**
 * Sets up centralized event handlers for all domain events.
 * All events go through sequence tracking and gap detection.
 * State updates only occur when events are successfully processed.
 */
/** The onAny listener that consumes seqs no event listener sequenced. */
let seqBookkeeper: ((event: string, data: unknown) => void) | null = null;
/** Resets the sequence gate when this socket creates a lobby (see setupEventHandlers). */
let lobbyCreatedSeqReset: ServerToClientEvents['lobby_created'] | null = null;

export function setupEventHandlers(socket: TypedClientSocket): void {
  // ============================================================================
  // SESSION DOMAIN EVENTS
  // ============================================================================

  // NON-STANDARD: complex Player construction + conditional teams[] push
  socket.on('session:player_joined', (data) => {
    const { handleEvent } = useEventSync.getState();
    const processed = handleEvent('session:player_joined', data, socket);

    if (processed) {
      const { currentLobby, setLobby } = useGameState.getState();
      if (currentLobby) {
        // Phase 45-05: schema marks data.avatar optional (new joiners may
        // not have selected one yet). Default to 'warrior' until the
        // session:avatar_selected event lands.
        const avatar: AvatarClass = data.avatar ?? 'warrior';
        const newPlayer: Player = {
          id: data.playerId,
          name: data.playerName,
          team: data.team,
          avatar,
          avatarClass: avatar,
          isHost: false,
          hasSubmittedScore: false,
          level: 1,
          seatIndex: data.seatIndex,
        };
        // Also update currentLobby.teams[team] — the Battle Teams panel
        // reads from `teams[team]`, not `players`. Without this push the
        // host's team panel stays empty for the new joiner until they
        // explicitly pick a team (which fires session:team_changed and
        // does update teams). Skip if the player is already in the team
        // (idempotent in case the event replays).
        const team = data.team as TeamType | undefined;
        const updatedTeams = team && currentLobby.teams[team]
          ? {
              ...currentLobby.teams,
              [team]: currentLobby.teams[team].some(p => p.id === newPlayer.id)
                ? currentLobby.teams[team]
                : [...currentLobby.teams[team], newPlayer],
            }
          : currentLobby.teams;
        const updatedLobby = {
          ...currentLobby,
          // Dedup by id — mirror the teams guard above. session:player_joined can
          // replay (reconnect/refresh re-sends presence), and without this guard the
          // player list grows a duplicate (e.g. the host seeing themselves twice).
          players: currentLobby.players.some(p => p.id === newPlayer.id)
            ? currentLobby.players
            : [...currentLobby.players, newPlayer],
          teams: updatedTeams,
        };
        setLobby(updatedLobby);
      }
    }
  });

  // Pure setLobby handlers — registerSyncedLobbyHandler
  registerSyncedLobbyHandler(socket, 'session:player_left', (data, lobby) => ({
    ...lobby,
    // A removed player is offline; take them off that list too.
    ...(lobby.offlinePlayerIds && {
      offlinePlayerIds: lobby.offlinePlayerIds.filter(id => id !== data.playerId),
    }),
    players: lobby.players.filter(p => p.id !== data.playerId),
    // Mirror the players[] removal in teams[*] so the Battle Teams
    // panel stops showing the player after they leave.
    teams: {
      developers: lobby.teams.developers.filter(p => p.id !== data.playerId),
      qa: lobby.teams.qa.filter(p => p.id !== data.playerId),
      spectators: lobby.teams.spectators.filter(p => p.id !== data.playerId),
    },
  }));

  // MIXED: setLobby + setPlayer (D-17: host-gated UI must update without a reload)
  registerSyncedHandler(socket, 'session:host_changed', (data) => {
    const { currentLobby, currentPlayer, setLobby, setPlayer } = useGameState.getState();
    if (currentLobby) {
      setLobby({
        ...currentLobby,
        hostId: data.newHostId,
        players: currentLobby.players.map(p => ({
          ...p,
          isHost: p.id === data.newHostId
        }))
      });
    }
    if (currentPlayer) {
      const isHost = currentPlayer.id === data.newHostId;
      if (currentPlayer.isHost !== isHost) {
        setPlayer({ ...currentPlayer, isHost });
      }
    }
  });

  registerSyncedLobbyHandler(socket, 'session:co_hosts_changed', (data) => ({
    coHostIds: [...data.coHostIds],
  }));

  registerSyncedLobbyHandler(socket, 'session:player_connection_changed', (data, lobby) => {
    const current = lobby.offlinePlayerIds ?? [];
    const without = current.filter(id => id !== data.playerId);
    return { offlinePlayerIds: data.connected ? without : [...without, data.playerId] };
  });

  // MIXED: setLobby + requestBattleRemount
  registerSyncedHandler(socket, 'session:phase_changed', (data) => {
    useGameState.getState().clearSpecialWarning();
    // The team attack belongs to the ticket that was just discussed. The server stops its
    // countdown without an event when the host moves on, so clear it here or it stays on
    // the next boss. It starts around the reveal, so those two phases keep it.
    if (data.newPhase !== 'reveal' && data.newPhase !== 'discussion') {
      useGameState.getState().setCountdown(null);
    }
    preloadBossArt(data.nextBossSprite);
    const { currentLobby, setLobby, requestBattleRemount } = useGameState.getState();
    if (currentLobby) {
      const updatedLobby = {
        ...currentLobby,
        gamePhase: data.newPhase as GamePhase,
        ...(data.completedTickets !== undefined && { completedTickets: data.completedTickets }),
      };
      setLobby(updatedLobby);

      // Phase 42-02b Task 2: BattleScreen remount on phase entry to 'battle'
      // (formerly handled in GamePage.tsx:201-216 lobby_updated handler).
      if (
        data.oldPhase !== 'battle' &&
        data.newPhase === 'battle' &&
        typeof requestBattleRemount === 'function'
      ) {
        requestBattleRemount();
      }
    }
  });

  // MIXED: setLobby + setPlayer
  registerSyncedHandler(socket, 'session:team_changed', (data) => {
    const { currentLobby, currentPlayer, setLobby, setPlayer } = useGameState.getState();
    if (currentLobby) {
      // D-19: a voter who moves to Spectators before the reveal loses their vote.
      // D-31: in a Simple lobby any team change during 'battle' clears it too
      // (mirrors EstimationManager.handleTeamChanged on the server).
      const clearVote =
        currentLobby.gamePhase === 'battle' &&
        (data.newTeam === 'spectators' ||
          (getGameMode(currentLobby) === 'simple' && data.oldTeam !== data.newTeam));
      const voteReset = clearVote
        ? { hasSubmittedScore: false, currentScore: undefined }
        : {};
      // D-35: the server assigns the seat on every team change
      const seat = { seatIndex: data.seatIndex };
      const moved = currentLobby.players.find(p => p.id === data.playerId);
      const updatedLobby = {
        ...currentLobby,
        players: currentLobby.players.map(p =>
          p.id === data.playerId ? { ...p, ...voteReset, ...seat, team: data.newTeam as TeamType } : p
        ),
        teams: {
          ...currentLobby.teams,
          [data.newTeam]: [
            ...(currentLobby.teams[data.newTeam as TeamType] || []).filter(p => p.id !== data.playerId),
            moved ? { ...moved, ...voteReset, ...seat, team: data.newTeam as TeamType } : undefined
          ].filter((p): p is Player => !!p),
          [data.oldTeam]: currentLobby.teams[data.oldTeam as TeamType]?.filter(p => p.id !== data.playerId) || []
        }
      };
      setLobby(updatedLobby);

      // Also update currentPlayer if this is for the current player
      if (currentPlayer && currentPlayer.id === data.playerId) {
        setPlayer({ ...currentPlayer, ...voteReset, ...seat, team: data.newTeam as TeamType });
      }
    }
  });

  // D-14: server re-armed the voting timer after a no-vote timeout (null clears it)
  registerSyncedLobbyHandler(socket, 'estimation:timer_updated', (data) => ({
    currentTimer: data.currentTimer ?? undefined,
  }));

  // D-23: Simple auto-reveal countdown. Anchor on the client clock at receipt so
  // server clock skew cannot shift the 3-2-1; null clears it.
  registerSyncedLobbyHandler(socket, 'estimation:reveal_countdown', (data) => ({
    revealCountdown: data.remainingMs === null
      ? undefined
      : { startedAt: Date.now(), durationMs: data.remainingMs },
  }));

  // MIXED: setLobby + setPlayer
  registerSyncedHandler(socket, 'session:avatar_selected', (data) => {
    const { currentLobby, currentPlayer, setLobby, setPlayer } = useGameState.getState();
    if (currentLobby) {
      const updatedLobby = {
        ...currentLobby,
        // Receipt of session:avatar_selected implies the player flipped
        // their hasSelectedAvatar gate on the server. Mirror that on the
        // client so GamePage.renderGamePhase() drops them out of the
        // AvatarSelection screen for all viewers (own player AND remote
        // peers, which is what the lobby roster cares about). See
        // .planning/debug/resolved/avatar-selection-skipped.md.
        players: currentLobby.players.map(p =>
          p.id === data.playerId
            ? { ...p, avatar: data.avatar as AvatarClass, avatarClass: data.avatar as AvatarClass, hasSelectedAvatar: true }
            : p
        )
      };
      setLobby(updatedLobby);

      // Also update currentPlayer if this is for the current player
      if (currentPlayer && currentPlayer.id === data.playerId) {
        setPlayer({ ...currentPlayer, avatar: data.avatar as AvatarClass, avatarClass: data.avatar as AvatarClass, hasSelectedAvatar: true });
      }
    }
  });

  // --------------------------------------------------------------------------
  // Phase 42-02b: New fine-grained session events absorbing the retired
  // `lobby_updated` full-state push. Each handler routes through the
  // useEventSync seq gate, then applies a scoped setLobby update.
  // --------------------------------------------------------------------------

  registerSyncedLobbyHandler(socket, 'session:tickets_updated', (data, lobby) => ({
    ...lobby,
    tickets: data.tickets as JiraTicket[]
  }));

  // D-16 / RESEARCH Pitfall 6: LobbyReadyButton reads currentPlayer.isReady, so a
  // server-side Ready clear (mode switch) must update it too.
  registerSyncedHandler(socket, 'session:player_ready_changed', (data) => {
    const { currentLobby, currentPlayer, setLobby, setPlayer } = useGameState.getState();
    if (!currentLobby) return;
    setLobby({
      ...currentLobby,
      players: currentLobby.players.map(p =>
        p.id === data.playerId ? { ...p, isReady: !!data.isReady } : p
      ),
    });
    if (currentPlayer && currentPlayer.id === data.playerId) {
      setPlayer({ ...currentPlayer, isReady: !!data.isReady });
    }
  });

  registerSyncedLobbyHandler(socket, 'session:lobby_renamed', (data, lobby) => ({
    ...lobby,
    name: data.name
  }));

  registerSyncedLobbyHandler(socket, 'session:settings_updated', (data, lobby) => {
    // WR-02: save the D-11 preset when the server confirms a mode this client
    // requested, even if the request already timed out.
    if (data.gameMode) confirmGameMode(data.gameMode, data.changedByName);
    return {
      ...lobby,
      ...(data.timerSettings && { timerSettings: data.timerSettings as TimerSettings }),
      ...(data.jiraSettings && { jiraSettings: data.jiraSettings as JiraSettings }),
      ...(data.estimationSettings && { estimationSettings: data.estimationSettings as EstimationSettings }),
      ...(data.gameMode && { gameMode: data.gameMode }),
    };
  });

  // MIXED: full-state replace (no currentLobby guard — data.lobby IS the new lobby)
  registerSyncedHandler(socket, 'session:game_reset', (data) => {
    const { setLobby, setSessionSummaries } = useGameState.getState();
    // Full-state replace — major reset (restart_game / proceed_next_level).
    setLobby(data.lobby as Lobby);
    // A restart starts a new session; drop the last stats card. (A new
    // summary arrives with the next victory / game_over.)
    if (data.lobby.gamePhase === 'lobby') setSessionSummaries(null);
  });

  // v6.0 audit INT-5: stats arrive with the victory / game_over phase change,
  // before those screens mount, so the store holds them for the card.
  // applyDuplicate: on a reload the server re-sends the summary right after
  // system:full_state carrying the full_state seq (already seen), and it
  // replaces the summaries wholesale, so applying it again is safe.
  registerSyncedHandler(socket, 'stats:session_summary', (data) => {
    useGameState.getState().setSessionSummaries(data.summaries, data.throwTitle);
  }, { applyDuplicate: true });

  // MIXED: setLobby + requestBattleRemount
  registerSyncedHandler(socket, 'session:ticket_advanced', (data) => {
    const { currentLobby, setLobby, requestBattleRemount } = useGameState.getState();
    if (currentLobby) {
      // Reset per-ticket vote state on the client. Server resets these in
      // EstimationManager.beginRound (via handleProceedNextLevel) but
      // the fine-grained session:ticket_advanced payload only carries
      // currentTicket — without this reset, players stay marked as
      // hasSubmittedScore=true from the previous ticket and the vote-
      // indicator UI is wrong for the new ticket.
      setLobby({
        ...currentLobby,
        currentTicket: data.currentTicket as JiraTicket,
        players: currentLobby.players.map(p => ({
          ...p,
          hasSubmittedScore: false,
          currentScore: undefined,
        })),
      });
      // Phase 42-02b Task 2: BattleScreen mid-battle ticket-change remount
      // (formerly handled in GamePage.tsx:201-216 lobby_updated handler).
      if (currentLobby.gamePhase === 'battle' && typeof requestBattleRemount === 'function') {
        requestBattleRemount();
      }
    }
  });

  // ============================================================================
  // ESTIMATION DOMAIN EVENTS
  // ============================================================================

  registerSyncedLobbyHandler(socket, 'estimation:vote_cast', (data, lobby) => ({
    ...lobby,
    players: lobby.players.map(p =>
      p.id === data.playerId ? { ...p, hasSubmittedScore: true } : p
    )
  }));

  // MIXED: setLobby (multiple fields) + setPlayer
  registerSyncedHandler(socket, 'estimation:votes_revealed', (data) => {
    useGameState.getState().clearSpecialWarning();
    const { currentLobby, setLobby } = useGameState.getState();
    if (currentLobby) {
      // Canonical payload (schema): { votes: Record<playerId, score | '?'>, team: TeamType }
      // One event emitted per non-empty team server-side; merge votes for
      // the players belonging to data.team. The legacy `teamScores` fallback
      // was removed in Phase 45-03 when the legacy scores_revealed emit was deleted.
      const votesByPlayer: Record<string, VoteValue> | undefined = data?.votes;
      // Schema declares team as TeamType (which includes 'spectators'), but
      // votes_revealed is only ever emitted for 'developers' | 'qa'.
      const eventTeam = data?.team === 'spectators' ? undefined : data?.team;

      if (!votesByPlayer) return;

      const updatedPlayers = currentLobby.players.map(p => {
        // If event is team-scoped, only mutate that team's players.
        if (eventTeam && p.team !== eventTeam) return p;
        const score = votesByPlayer[p.id];
        return score !== undefined ? { ...p, currentScore: score } : p;
      });
      // Mirror scores into teams[*]: Discussion.tsx renders the vote grid from
      // currentLobby.teams.developers/qa, NOT players[]. Re-derive teams from
      // the updated players so the two collections can't drift (same invariant
      // the session:player_joined / player_left handlers maintain).
      const updatedLobby = {
        ...currentLobby,
        revealReason: data.reason,
        players: updatedPlayers,
        teams: {
          ...currentLobby.teams,
          developers: updatedPlayers.filter(p => p.team === 'developers'),
          qa: updatedPlayers.filter(p => p.team === 'qa'),
          spectators: updatedPlayers.filter(p => p.team === 'spectators'),
        },
      };
      setLobby(updatedLobby);

      // Keep the local player's own currentScore in sync — Discussion's
      // auto-select and "Current vote" echo read currentPlayer.currentScore.
      const { currentPlayer, setPlayer } = useGameState.getState();
      if (currentPlayer && (!eventTeam || currentPlayer.team === eventTeam)) {
        const mine = votesByPlayer[currentPlayer.id];
        if (mine !== undefined) {
          setPlayer({ ...currentPlayer, currentScore: mine });
        }
      }
    }
  });

  // NON-STANDARD: seq-guard only, NO state update. The phase transition and
  // completedTickets arrive on session:phase_changed.
  socket.on('estimation:discussion_ended', (data) => {
    useEventSync.getState().handleEvent('estimation:discussion_ended', data, socket);
  });

  // MIXED: setLobby (players + teams) + setPlayer
  registerSyncedHandler(socket, 'estimation:discussion_vote_updated', (data) => {
    const { currentLobby, setLobby } = useGameState.getState();
    if (currentLobby) {
      // Mirror per-vote updates into BOTH players[] and teams[*] —
      // Discussion.tsx renders the live vote grid from teams.developers/qa,
      // so a players-only write would never show mid-discussion re-votes.
      const updatedPlayers = currentLobby.players.map(p =>
        p.id === data.playerId ? { ...p, currentScore: data.score as VoteValue } : p
      );
      setLobby({
        ...currentLobby,
        players: updatedPlayers,
        teams: {
          ...currentLobby.teams,
          developers: updatedPlayers.filter(p => p.team === 'developers'),
          qa: updatedPlayers.filter(p => p.team === 'qa'),
          spectators: updatedPlayers.filter(p => p.team === 'spectators'),
        },
      });
      // Keep currentPlayer in sync if this is the local player's vote.
      const { currentPlayer, setPlayer } = useGameState.getState();
      if (currentPlayer && currentPlayer.id === data.playerId) {
        setPlayer({ ...currentPlayer, currentScore: data.score as VoteValue });
      }
    }
  });

  // WR-01: the server's roster-based per-team statuses; Discussion renders from these.
  registerSyncedLobbyHandler(socket, 'estimation:discussion_status', (data, lobby) => ({
    ...lobby,
    discussionStatus: { ticketId: data.ticketId, teamStatuses: data.teamStatuses, voterIds: data.voterIds },
  }));

  // ============================================================================
  // COMBAT DOMAIN EVENTS
  // ============================================================================

  // MIXED: setBoss + setLobby
  registerSyncedHandler(socket, 'combat:boss_damaged', (data) => {
    // Phase 45-05B L4: also mirror to currentLobby.boss (the GamePage
    // boss_attacked handler used to do this; consolidated here).
    const { currentBoss, setBoss, currentLobby, setLobby } = useGameState.getState();
    const newHealth = data.newHp ?? currentBoss?.currentHealth;
    if (currentBoss) {
      const updatedBoss: Boss = { ...currentBoss, currentHealth: newHealth! };
      setBoss(updatedBoss);
    }
    if (currentLobby?.boss && newHealth !== undefined) {
      setLobby({ ...currentLobby, boss: { ...currentLobby.boss, currentHealth: newHealth } });
    }
    // Your own hits float the real damage over the boss (and drive its flash and sound).
    const { currentPlayer, addAttackAnimation } = useGameState.getState();
    if (currentPlayer && data.playerId === currentPlayer.id && data.damage > 0) {
      addAttackAnimation({
        id: `hit-${data.playerId}-${data.seq ?? Date.now()}`,
        playerId: data.playerId,
        damage: data.damage,
        timestamp: Date.now(),
        x: Math.round(Math.random() * 120 - 60),
        y: Math.round(Math.random() * 40),
        kind: 'boss_hit',
        isCrit: !!data.isCrit,
      });
    }
    // Phase 54 D-11: every client (not only the attacker) sees boss crits.
    if (data.isCrit) {
      useGameState.getState().showBossCrit({
        id: `crit-${data.playerId}-${data.seq ?? Date.now()}`,
        amount: data.damage,
      });
    }
  });

  // Phase 59 D-03: your own miss floats over the boss. It changes no HP, and only
  // your own misses show.
  registerSyncedHandler(socket, 'combat:attack_missed', (data) => {
    const { currentPlayer, addAttackAnimation } = useGameState.getState();
    if (!currentPlayer || data.playerId !== currentPlayer.id) return;
    addAttackAnimation({
      id: `miss-${data.playerId}-${data.seq ?? Date.now()}`,
      playerId: data.playerId,
      damage: 0,
      timestamp: Date.now(),
      x: Math.round(Math.random() * 120 - 60),
      y: Math.round(Math.random() * 40),
      kind: 'boss_miss',
    });
  });

  // MIXED: setBoss + setLobby
  registerSyncedHandler(socket, 'combat:boss_healed', (data) => {
    const { currentBoss, setBoss, currentLobby, setLobby } = useGameState.getState();
    if (currentBoss) {
      setBoss({ ...currentBoss, currentHealth: data.newHp });
    }
    if (currentLobby?.boss) {
      setLobby({ ...currentLobby, boss: { ...currentLobby.boss, currentHealth: data.newHp } });
    }
  });

  // MIXED: setBoss + setLobby
  registerSyncedHandler(socket, 'combat:boss_defeated', (_data) => {
    useGameState.getState().clearSpecialWarning();
    const { currentBoss, setBoss, currentLobby, setLobby } = useGameState.getState();
    if (currentBoss) {
      setBoss({ ...currentBoss, defeated: true });
    }
    if (currentLobby?.boss) {
      setLobby({ ...currentLobby, boss: { ...currentLobby.boss, defeated: true } });
    }
  });

  // MIXED: setLobby + addPendingDamage (CRITICAL: addPendingDamage must not be dropped)
  registerSyncedHandler(socket, 'combat:player_damaged', (data) => {
    const { currentLobby, setLobby, addPendingDamage } = useGameState.getState();
    if (currentLobby) {
      const updatedLobby = {
        ...currentLobby,
        playerCombatStates: {
          ...currentLobby.playerCombatStates,
          [data.playerId]: {
            ...currentLobby.playerCombatStates[data.playerId],
            hp: data.newHp
          }
        }
      };
      setLobby(updatedLobby);
    }

    // Phase 42-01 (FIX-04): push floating damage popup event for client feedback.
    // Server-side damage path is unchanged; this is a perceptual signal only.
    addPendingDamage({
      id: `${data.playerId}-${data.seq ?? Date.now()}`,
      playerId: data.playerId,
      amount: data.damage,
      position: {
        x: typeof window !== 'undefined' ? window.innerWidth / 2 : 0,
        y: typeof window !== 'undefined' ? window.innerHeight / 2 : 0,
      },
    });
  });

  // Someone joined, or left the spectators, while the fight was already running.
  registerSyncedLobbyHandler(socket, 'combat:player_joined_fight', (data, lobby) => ({
    ...lobby,
    playerCombatStates: {
      ...lobby.playerCombatStates,
      [data.playerId]: { hp: data.hp, maxHp: data.maxHp, isDowned: false },
    },
  }));

  // reviveEndsAt is the client's copy of the server's 10s down timer
  // (CombatManager.DOWN_TIMER_MS). Expiry while still downed means out of the
  // fight, because the server does not send a ghost event to the client.
  registerSyncedLobbyHandler(socket, 'combat:player_downed', (data, lobby) => ({
    ...lobby,
    playerCombatStates: {
      ...lobby.playerCombatStates,
      [data.playerId]: {
        ...lobby.playerCombatStates[data.playerId],
        isDowned: true,
        reviveEndsAt: Date.now() + data.countdownSeconds * 1000
      }
    }
  }));

  // MIXED: setLobby + clearRevivalSession
  registerSyncedHandler(socket, 'combat:player_revived', (data) => {
    const { currentLobby, setLobby, clearRevivalSession } = useGameState.getState();
    if (currentLobby) {
      const updatedLobby = {
        ...currentLobby,
        playerCombatStates: {
          ...currentLobby.playerCombatStates,
          [data.playerId]: {
            ...currentLobby.playerCombatStates[data.playerId],
            isDowned: false,
            reviveEndsAt: undefined,
            hp: data.newHp,
            revivedBy: data.reviverId
          }
        }
      };
      setLobby(updatedLobby);
    }
    // Phase 45-04: clear the peer-visible revival channel state on completion.
    clearRevivalSession(data.playerId);
  });

  // Phase 45-04: revival channel UX for peers — NON-STANDARD (upsertRevivalSession)
  socket.on('combat:revival_started', (data) => {
    const { handleEvent } = useEventSync.getState();
    const processed = handleEvent('combat:revival_started', data, socket);
    if (!processed) return;
    useGameState.getState().upsertRevivalSession({
      reviverId: data.reviverId,
      targetId: data.targetId,
      percent: 0,
      startedAt: Date.now(),
      durationMs: data.durationMs,
    });
  });

  // NON-STANDARD: updateRevivalProgress
  socket.on('combat:revival_progress', (data) => {
    const { handleEvent } = useEventSync.getState();
    const processed = handleEvent('combat:revival_progress', data, socket);
    if (!processed) return;
    useGameState.getState().updateRevivalProgress(data.targetId, data.percent);
  });

  // NON-STANDARD: clearRevivalSession (target-level)
  socket.on('combat:revival_cancelled', (data) => {
    const { handleEvent } = useEventSync.getState();
    const processed = handleEvent('combat:revival_cancelled', data, socket);
    if (!processed) return;
    useGameState.getState().clearRevivalSession(data.targetId);
  });

  // Shield absorption: no HP change on its own (a partial absorb is followed by
  // combat:player_damaged for the remainder), so this only drives the avatar's
  // shield glow + floating "BLOCKED N", which every client renders.
  registerSyncedHandler(socket, 'combat:shield_absorbed', (data) => {
    if (data.absorbed <= 0) return;
    useGameState.getState().showShieldBlock(data.playerId, {
      id: `shield-${data.playerId}-${data.seq ?? Date.now()}`,
      amount: data.absorbed,
    });
  });

  // Phase 54 D-12: dodge popup over the dodging player, rendered by every client.
  registerSyncedHandler(socket, 'combat:player_dodged', (data) => {
    useGameState.getState().showDodge(data.playerId, {
      id: `dodge-${data.playerId}-${data.seq ?? Date.now()}`,
    });
  });

  // Phase 54 D-13: effect applied (a repeat of the same type refreshes it, D-07).
  // Phase 59: a player debuff also floats a popup. The reconnect snapshot below
  // doesn't pass through here, so it restores icons without one.
  registerSyncedHandler(socket, 'combat:effect_applied', (data) => {
    const key = data.targetKind === 'boss' ? BOSS_EFFECT_KEY : data.playerId;
    if (!key) return;
    useGameState.getState().applyEffect(key, {
      effectType: data.effectType,
      value: data.value,
      durationMs: data.durationMs,
      remainingMs: data.remainingMs,
    });
    if (data.targetKind === 'player' && (data.effectType === 'silenced' || data.effectType === 'drained')) {
      useGameState.getState().showDebuffPopup(key, {
        id: `${data.effectType}-${key}-${data.seq ?? Date.now()}`,
        type: data.effectType,
      });
    }
  });

  // Phase 54 D-13: effect expired.
  registerSyncedHandler(socket, 'combat:effect_expired', (data) => {
    const key = data.targetKind === 'boss' ? BOSS_EFFECT_KEY : data.playerId;
    if (!key) return;
    useGameState.getState().expireEffect(key, data.effectType);
  });

  // Phase 45-04: floating heal popup — MIXED: setLobby + addPendingDamage
  registerSyncedHandler(socket, 'combat:player_healed', (data) => {
    const { currentLobby, setLobby, addPendingDamage } = useGameState.getState();
    if (currentLobby) {
      const updatedLobby = {
        ...currentLobby,
        playerCombatStates: {
          ...currentLobby.playerCombatStates,
          [data.playerId]: {
            ...currentLobby.playerCombatStates[data.playerId],
            hp: data.newHp,
            // If this heal restored a downed player above 0 hp, lift the flag.
            isDowned: data.newHp > 0 ? false : currentLobby.playerCombatStates[data.playerId]?.isDowned,
            reviveEndsAt: data.newHp > 0 ? undefined : currentLobby.playerCombatStates[data.playerId]?.reviveEndsAt,
          },
        },
      };
      setLobby(updatedLobby);
    }
    addPendingDamage({
      id: `heal-${data.playerId}-${data.seq ?? Date.now()}`,
      playerId: data.playerId,
      amount: data.healAmount,
      type: 'heal',
      position: {
        x: typeof window !== 'undefined' ? window.innerWidth / 2 : 0,
        y: typeof window !== 'undefined' ? window.innerHeight / 2 : 0,
      },
    });
  });

  registerSyncedLobbyHandler(socket, 'combat:modifier_updated', (data, lobby) => ({
    ...lobby,
    battleModifier: data.modifier
  }));

  // NON-STANDARD: setCountdown (not setLobby)
  socket.on('combat:countdown_started', (data) => {
    const { handleEvent } = useEventSync.getState();
    const processed = handleEvent('combat:countdown_started', data, socket);

    if (processed) {
      const { setCountdown } = useGameState.getState();
      setCountdown({
        active: true,
        remainingSeconds: data.durationSeconds,
        multiplier: 3.0,
      });
    }
  });

  // NON-STANDARD: setCountdown (not setLobby)
  socket.on('combat:countdown_tick', (data) => {
    const { handleEvent } = useEventSync.getState();
    const processed = handleEvent('combat:countdown_tick', data, socket);

    if (processed) {
      const { setCountdown } = useGameState.getState();
      setCountdown({
        active: true,
        remainingSeconds: data.remainingSeconds,
        multiplier: data.multiplier,
      });
    }
  });

  // NON-STANDARD: setCountdown + setTimeout
  socket.on('combat:countdown_complete', (data) => {
    const { handleEvent } = useEventSync.getState();
    const processed = handleEvent('combat:countdown_complete', data, socket);

    if (processed) {
      const { setCountdown } = useGameState.getState();
      // Keep countdown visible briefly for team attack animation
      setCountdown({
        active: false,
        remainingSeconds: 0,
        multiplier: data.finalMultiplier,
      });

      // Clear after animation
      setTimeout(() => {
        useGameState.getState().setCountdown(null);
      }, 2000);
    }
  });

  // MIXED: setBoss only (no setLobby)
  registerSyncedHandler(socket, 'combat:team_attack', (data) => {
    const { currentBoss, setBoss } = useGameState.getState();
    if (currentBoss) {
      const updatedBoss: Boss = {
        ...currentBoss,
        currentHealth: data.newBossHp
      };
      setBoss(updatedBoss);
    }
  });

  // NON-STANDARD: setSpecialWarning, or setTelegraph + setTimeout
  socket.on('combat:boss_telegraph', (data) => {
    const { handleEvent } = useEventSync.getState();
    const processed = handleEvent('combat:boss_telegraph', data, socket);
    if (processed) {
      // Phase 59: a mechanic's warning has its own field and lasts exactly delayMs.
      if (data.kind) {
        useGameState.getState().setSpecialWarning(
          {
            id: `warning-${data.seq}`,
            kind: data.kind,
            targetIds: data.targetIds ?? (data.targetId ? [data.targetId] : []),
            percent: data.effectPercent ?? 0,
            effectDurationMs: data.effectDurationMs ?? 0,
            bossType: data.bossType ?? '',
          },
          data.delayMs,
        );
        return;
      }
      const { setTelegraph } = useGameState.getState();
      setTelegraph({
        message: data.message,
        delayMs: data.delayMs,
        targetId: data.targetId,
        attackType: data.attackType,
        visualEffect: data.visualEffect || 'none',
        bossType: data.bossType,
      });
      // Auto-clear telegraph after duration
      setTimeout(() => {
        const { clearTelegraph } = useGameState.getState();
        clearTelegraph();
      }, data.delayMs + 500); // Extra 500ms for attack animation
    }
  });

  // NON-STANDARD: setBossEnraged
  socket.on('combat:boss_enraged', (data) => {
    const { handleEvent } = useEventSync.getState();
    const processed = handleEvent('combat:boss_enraged', data, socket);
    if (processed) {
      const { setBossEnraged } = useGameState.getState();
      setBossEnraged(data.message);
    }
  });

  // NON-STANDARD: setBossPhase (3-arg call)
  socket.on('combat:boss_phase_transition', (data) => {
    const { handleEvent } = useEventSync.getState();
    const processed = handleEvent('combat:boss_phase_transition', data, socket);
    if (processed) {
      const { setBossPhase } = useGameState.getState();
      setBossPhase(data.newPhase, data.message, data.bossType);
    }
  });

  // ============================================================================
  // MINION EVENTS
  // ============================================================================

  // NON-STANDARD: addMinion (no setLobby at all)
  socket.on('combat:minion_spawned', (data) => {
    const { handleEvent } = useEventSync.getState();
    const processed = handleEvent('combat:minion_spawned', data, socket);

    if (processed) {
      const { addMinion } = useGameState.getState();
      addMinion({
        playerId: data.playerId,
        hp: data.hp,
        maxHp: data.maxHp,
        isAlive: true,
      });
    }
  });

  // NON-STANDARD: seq-guard only, no state action
  socket.on('combat:minion_attack', (data) => {
    const { handleEvent } = useEventSync.getState();
    handleEvent('combat:minion_attack', data, socket);
    // Visual effects handled by UI components
  });

  // MIXED: setBoss only (registerSyncedHandler — seq-guard + store action)
  registerSyncedHandler(socket, 'combat:minion_heal_boss', (data) => {
    const { currentBoss, setBoss } = useGameState.getState();
    if (currentBoss) {
      const updatedBoss: Boss = {
        ...currentBoss,
        currentHealth: data.newBossHp
      };
      setBoss(updatedBoss);
    }
  });

  // MIXED: reads minions Map + addMinion (no setLobby)
  registerSyncedHandler(socket, 'combat:minion_damaged', (data) => {
    const { minions, addMinion } = useGameState.getState();
    const minion = minions.get(data.playerId);
    if (minion) {
      addMinion({
        ...minion,
        hp: data.newHp,
      });
    }
  });

  // NON-STANDARD: complex setTimeout + conditional removeMinion
  socket.on('combat:minion_killed', (data) => {
    const { handleEvent } = useEventSync.getState();
    const processed = handleEvent('combat:minion_killed', data, socket);

    if (processed) {
      const { minions, addMinion, removeMinion } = useGameState.getState();
      const minion = minions.get(data.playerId);
      if (minion) {
        addMinion({
          ...minion,
          hp: 0,
          isAlive: false,
        });

        // If respawn scheduled (respawnInSeconds > 0), minion will re-appear via minion_spawned
        // If no respawn (team switched), remove from map after animation
        if (data.respawnInSeconds === 0) {
          setTimeout(() => {
            removeMinion(data.playerId);
          }, 1000);
        }
      }
    }
  });

  // ============================================================================
  // YOUTUBE SYNC (Phase 45-04)
  // ============================================================================

  // NON-STANDARD: useAudio — no seq-guard at all
  // Host plays YouTube music → all peers load and play the same video.
  socket.on('youtube_play_synced', (data) => {
    if (!data?.videoId) return;
    useAudio.getState().playYoutubeAudio(data.videoId);
  });

  // NON-STANDARD: useAudio — no seq-guard, no data
  socket.on('youtube_stop_synced', () => {
    useAudio.getState().stopYoutubeAudio();
  });

  // ============================================================================
  // SYSTEM EVENTS
  // ============================================================================

  // NON-STANDARD: handleFullStateRefresh (not handleEvent) + setLobby
  socket.on('system:full_state', (data) => {
    const { handleFullStateRefresh } = useEventSync.getState();
    const { setLobby } = useGameState.getState();

    handleFullStateRefresh(data.lobby, data.seq);
    setLobby(data.lobby);
  });

  // Review WR-01: the sequence gate skips seq <= lastSeq. Joins and reconnects
  // reset lastSeq through system:full_state, but create_lobby sends none, and a
  // new lobby's seqs start low. lobby_created names the last one its lobby
  // already contains, so the host's first event is the next in order. Without this, a host who left one lobby and
  // created another would drop the new lobby's events as duplicates. The
  // creator's socket joins the room right before lobby_created, so nothing of
  // the new lobby can arrive before it. Kept by reference: GamePage and
  // useWebSocket listen to lobby_created too.
  if (lobbyCreatedSeqReset) socket.off('lobby_created', lobbyCreatedSeqReset);
  lobbyCreatedSeqReset = ({ lobby, seq }) => {
    useEventSync.getState().handleFullStateRefresh(lobby, seq ?? 0);
  };
  socket.on('lobby_created', lobbyCreatedSeqReset);

  // NON-STANDARD (Phase 54 D-14): unsequenced snapshot for late join / reconnect;
  // replaces all active effects wholesale.
  socket.on('combat:effects_snapshot', (data) => {
    useGameState.getState().hydrateEffects(data.effects);
  });

  // NON-STANDARD (Phase 60): unsequenced item counts, sent on rejoin. Registered
  // here so they aren't missed before GamePage mounts its item listeners.
  socket.on('item:inventory', (data) => {
    if (data.playerId !== useGameState.getState().currentPlayer?.id) return;
    useItemStore.getState().handleInventory(data.counts, useGameState.getState().currentLobby?.id);
  });

  // NON-STANDARD (Phase 60): your running cooldowns are sent again on rejoin, before
  // the battle screen (and useAbilitySync) has mounted, so they are stored here too.
  socket.on('ability:cooldown_started', (data) => {
    if (data.playerId !== useGameState.getState().currentPlayer?.id) return;
    useAbilities.getState().startCooldown(data.abilityId, data.durationMs, data.expiresAt);
  });

  // NON-STANDARD (55.1 S4): unsequenced lobby spell snapshot, sent only to a
  // rejoining socket in the same tick as system:full_state. Lobby has not
  // mounted yet on a reload, so hold it in a buffer that Lobby subscribes to.
  socket.on('lobby:spell_snapshot', (data) => {
    deliverSpellSnapshot(data.entries);
  });

  // NON-STANDARD (Phase 58): throws are unsequenced on purpose, so a throw is
  // never replayed after a gap. The store drops what nobody can see.
  socket.on('simple:item_thrown', (data) => {
    useThrowStore.getState().receiveThrown(data);
  });

  socket.on('simple:throw_missed', (data) => {
    useThrowStore.getState().receiveMissed(data);
  });

  socket.on('player_nudged', showNudge);

  // NON-STANDARD: handleMissedEventsReplay
  socket.on('system:missed_events', (data) => {
    const { handleMissedEventsReplay } = useEventSync.getState();
    // Schema declares `data.events[i].data` as `unknown` (true at the wire boundary);
    // useEventSync narrows back to `{ seq? } & Record<string, unknown>` for indexing.
    handleMissedEventsReplay(data.events as Array<{ event: string; data: { seq?: number } & Record<string, unknown> }>);
  });

  // Council H1: wire recovery re-dispatch. useEventSync's processEventQueue and
  // handleMissedEventsReplay call this to re-apply buffered / missed events
  // through their registered handlers above, so recovered state mutations land
  // (previously the payloads were discarded and only lastSeq advanced).
  useEventSync.getState().setReplayDispatch((event, data) => {
    const emitter = socket as unknown as { listeners(ev: string): Array<(payload: unknown) => void> };
    emitter.listeners(event).forEach((fn) => fn(data));
  });

  // Sequenced events whose listeners don't call handleEvent (progression,
  // class mastery, items, abilities, combos) or that have no listener at all
  // (combat:player_entered_battle) still take a lobby seq. Unconsumed, the
  // next sequenced event looks like a gap, and recovery can't step past it, so
  // every later event stays buffered and the lobby stops updating (UAT bug #8
  // follow-on). onAny runs before the event's own listeners; the microtask
  // runs after them and consumes the seq only if none of them did.
  if (seqBookkeeper) socket.offAny(seqBookkeeper);
  seqBookkeeper = (event: string, data: unknown) => {
    if (event.startsWith('system:')) return;
    queueMicrotask(() => useEventSync.getState().noteDelivered(event, data, socket));
  };
  socket.onAny(seqBookkeeper);
}

/**
 * Removes all event listeners from the socket.
 * Call this when disconnecting or cleaning up.
 */
export function teardownEventHandlers(socket: Socket): void {
  // Tear down all handlers registered via registerSyncedLobbyHandler/registerSyncedHandler:
  teardownSyncedHandlers(socket as TypedClientSocket);

  // Explicit offs for non-standard handlers not registered via helpers:
  socket.off('session:player_joined');
  socket.off('estimation:discussion_ended');
  socket.off('combat:countdown_started');
  socket.off('combat:countdown_tick');
  socket.off('combat:countdown_complete');
  socket.off('combat:boss_telegraph');
  useGameState.getState().clearSpecialWarning();
  socket.off('combat:boss_enraged');
  socket.off('combat:boss_phase_transition');
  socket.off('combat:minion_spawned');
  socket.off('combat:minion_attack');
  socket.off('combat:minion_killed');
  socket.off('combat:revival_started');
  socket.off('combat:revival_progress');
  socket.off('combat:revival_cancelled');
  socket.off('youtube_play_synced');
  socket.off('youtube_stop_synced');
  socket.off('system:full_state');
  socket.off('combat:effects_snapshot');
  socket.off('item:inventory');
  socket.off('ability:cooldown_started');
  socket.off('lobby:spell_snapshot');
  socket.off('simple:item_thrown');
  socket.off('simple:throw_missed');
  socket.off('player_nudged');
  socket.off('system:missed_events');
  if (lobbyCreatedSeqReset) {
    socket.off('lobby_created', lobbyCreatedSeqReset);
    lobbyCreatedSeqReset = null;
  }

  if (seqBookkeeper) {
    socket.offAny(seqBookkeeper);
    seqBookkeeper = null;
  }

  // Council H1: drop the recovery re-dispatch bridge — its closure captures
  // this socket, so clear it to avoid re-applying through a torn-down socket.
  useEventSync.getState().setReplayDispatch(null);
}
