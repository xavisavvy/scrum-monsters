import { useEffect, useRef, useState, Suspense, lazy, type ReactNode } from 'react';
import { useParams, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useGameState } from '@/lib/stores/useGameState';
import { useItemSync, useItemStore, shouldResetInventory } from '@/lib/stores/useItemStore';
import { ITEM_REFUSED_CODE } from '@shared/itemCopy';
import { ItemAnnouncer } from '@/components/game/combat/ItemAnnouncer';
import { useComboSync } from '@/lib/stores/useComboState';
import { useAudio } from '@/lib/stores/useAudio';
import type { GamePhase, ServerToClientEvents } from '@shared/gameEvents';
import { LastLobbyStorage } from '@/lib/utils/lastLobbyStorage';
import { clearSession } from '@/lib/utils/sessionStorage';
import { PlayerNameStorage } from '@/lib/utils/playerNameStorage';
import { nameForJoin } from '@/lib/utils/rejoinNameStorage';
import { RemovedScreen } from '@/components/game/RemovedScreen';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { PageMeta } from '@/components/seo/PageMeta';
import { getGameMeta } from '@/components/seo/metaConfig';
import { TutorialOverlay } from '@/components/tutorial/TutorialOverlay';
import { BossIntroCard } from '@/components/game/BossIntroCard';
import { YoutubeAudioPlayer } from '@/components/ui/YoutubeAudioPlayer';
import { QualityRuntime } from '@/lib/settings/QualityRuntime';
import { SimpleReport } from '@/components/game/simple/SimpleReport';
import { ThrowTitleCard } from '@/components/game/simple/ThrowTitleCard';
import { useLobbyTheme } from '@/lib/hooks/useLobbyTheme';
import { failGameModeRequest } from '@/lib/utils/gameModeRequest';
import { claimReviveRefusal } from '@/lib/hooks/useReviveByTap';
import {
  BattleTicketArt,
  BattleTicketHeadline,
  BattleVictoryArt,
  BattleVictoryHeadline,
  BattleVictorySubhead,
  BattleReport,
  BattleDefeatArt,
  BattleDefeatHeadline,
} from '@/components/game/endScreens/battleSlots';

// Lazy load heavy game components
const Lobby = lazy(() => import('@/components/game/Lobby').then(m => ({ default: m.Lobby })));
const AvatarSelection = lazy(() => import('@/components/game/AvatarSelection').then(m => ({ default: m.AvatarSelection })));
const BattleScreen = lazy(() => import('@/components/game/BattleScreen').then(m => ({ default: m.BattleScreen })));
const SimpleScreen = lazy(() => import('@/components/game/simple/SimpleScreen').then(m => ({ default: m.SimpleScreen })));
const TicketCompleteScreen = lazy(() => import('@/components/game/endScreens/TicketCompleteScreen').then(m => ({ default: m.TicketCompleteScreen })));
const VictoryScreen = lazy(() => import('@/components/game/endScreens/VictoryScreen').then(m => ({ default: m.VictoryScreen })));
const GameOverScreen = lazy(() => import('@/components/game/endScreens/GameOverScreen').then(m => ({ default: m.GameOverScreen })));

function GameLoadingFallback() {
  return (
    <div className="fixed inset-0 flex items-center justify-center bg-gray-900">
      <div className="text-center">
        <div className="w-16 h-16 border-4 border-yellow-400 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-yellow-400 font-bold text-lg">Loading Game...</p>
        <p className="text-gray-400 text-sm mt-2">Preparing your quest...</p>
      </div>
    </div>
  );
}

// The end-screen and battle boundaries sit at the same tree position, so React
// reuses one ErrorBoundary instance across phases. Keying its reset on the
// phase (WR-02) stops a crash in one screen from hiding every later one.
function renderEndScreen(node: ReactNode, resetKey: string) {
  return (
    <Suspense fallback={<GameLoadingFallback />}>
      <ErrorBoundary
        resetKey={resetKey}
        fallback={
          <div className="retro-container bg-gray-900 flex items-center justify-center h-screen">
            <div className="text-center">
              <div className="text-xl font-bold text-red-400 mb-4">Something went wrong showing this screen.</div>
              <div className="text-sm text-gray-400">Reload the page to rejoin the game.</div>
            </div>
          </div>
        }
      >
        {node}
      </ErrorBoundary>
    </Suspense>
  );
}

/** True when `removal` is about the lobby at this address. */
function removedFrom(removal: { lobbyId: string } | null | undefined, lobbyId: string | undefined): boolean {
  return !!removal && !!lobbyId && removal.lobbyId.toUpperCase() === lobbyId.toUpperCase();
}

/**
 * Game route component - handles /game/:lobbyId
 * Manages all game phases: avatar_selection, lobby, battle
 * URL stays stable during phase transitions (server state drives rendering)
 */
/** The lobby the item counts belong to; outlives the page, so another lobby clears them. */
let inventoryLobbyId: string | undefined;

export default function GamePage() {
  const { lobbyId } = useParams<{ lobbyId: string }>();
  const navigate = useNavigate();
  const [isAttemptingJoin, setIsAttemptingJoin] = useState(false);

  // Per-field selectors only: GamePage must not re-render on boss HP, attack
  // animations or any other high-frequency store slice (perf trace F1).
  const socket = useWebSocket(s => s.socket);
  const emit = useWebSocket(s => s.emit);
  const reconnectToLobby = useWebSocket(s => s.reconnectToLobby);
  const getReconnectToken = useWebSocket(s => s.getReconnectToken);
  const removal = useWebSocket(s => s.removal);
  // While set, RemovedScreen stands in for the game.
  const removedHere = removal && removedFrom(removal, lobbyId) ? removal : null;
  const lobbyIdRef = useRef(lobbyId);
  lobbyIdRef.current = lobbyId;
  const hasLobby = useGameState(s => s.currentLobby !== null);
  const currentLobbyId = useGameState(s => s.currentLobby?.id);
  const lobbyPhase = useGameState(s => s.currentLobby?.gamePhase);
  const lobbyName = useGameState(s => s.currentLobby?.name);
  const completedTicketCount = useGameState(s => s.currentLobby?.completedTickets?.length ?? 0);
  const currentTicketId = useGameState(s => s.currentLobby?.currentTicket?.id);
  // Routing keys off the server's gameMode only, never off boss presence.
  const isSimple = useGameState(s => s.currentLobby?.gameMode === 'simple');
  const needsAvatarSelectionFlag = useGameState(
    s => !!s.currentPlayer && s.currentPlayer.hasSelectedAvatar === false,
  );
  // Phase 42-02b Task 2: BattleScreen remount control lives in the store so
  // eventHandlers.ts (session:phase_changed + session:ticket_advanced) can
  // trigger the remount centrally.
  const battleRemountKey = useGameState(s => s.battleRemountKey);
  const isBattleUnmounting = useGameState(s => s.isBattleUnmounting);

  const fadeOutMenuMusic = useAudio(s => s.fadeOutMenuMusic);

  // D-07: GamePage stays mounted across phases, so the tavern track plays
  // continuously through Simple rounds and their end screens. Lobby.tsx owns it
  // in the lobby phase.
  const simpleMusicActive = isSimple && !!lobbyPhase && lobbyPhase !== 'lobby' && lobbyPhase !== 'avatar_selection';
  useLobbyTheme(simpleMusicActive);

  // Item and combo listeners live here rather than in BattleScreen: that
  // remounts on every phase change, and items are awarded at ticket close,
  // right as the phase flips.
  useItemSync();
  useComboSync();

  // Inventories are per lobby on the server; don't carry one into another lobby.
  useEffect(() => {
    if (shouldResetInventory(inventoryLobbyId, currentLobbyId)) useItemStore.getState().resetInventory();
    inventoryLobbyId = currentLobbyId;
  }, [currentLobbyId]);

  // Refs that mirror state used inside the socket-listener handlers. Handlers
  // read from these refs (not from the captured state values) so the listener
  // useEffect can register exactly once per `socket` instance and never tear
  // down on currentLobby / currentPlayer changes — the teardown-during-emit
  // race was the root cause of the snapshot/last-lobby drift documented in
  // 41-RESEARCH.md. (Phase 42-02b removed lastGamePhaseRef along with the
  // deprecated `lobby_updated` handler — phase tracking + battle remount now
  // live in the store / eventHandlers.ts.)
  const currentLobbyRef = useRef(useGameState.getState().currentLobby);
  const currentPlayerRef = useRef(useGameState.getState().currentPlayer);
  useEffect(() => {
    // Keep the refs fresh through a subscription instead of a re-render.
    const sync = (st: ReturnType<typeof useGameState.getState>) => {
      currentLobbyRef.current = st.currentLobby;
      currentPlayerRef.current = st.currentPlayer;
    };
    sync(useGameState.getState());
    return useGameState.subscribe(sync);
  }, []);

  // WR-01: the Leave Game flow sets isLeavingLobby and navigates away. The
  // store is cleared here, when the game page itself unmounts, rather than
  // when the end screen unmounts: a phase change can unmount the end screen
  // while the data-router navigation is still pending, and an empty store
  // would then make the auto-join effect below re-join the lobby.
  useEffect(() => {
    return () => {
      const state = useGameState.getState();
      if (state.isLeavingLobby) state.clearAll();
    };
  }, []);

  // Auto-join lobby when navigating to /game/:lobbyId
  useEffect(() => {
    if (!lobbyId || !socket) return;

    // A removed player comes back by pressing Rejoin, never on their own.
    if (removedFrom(removal, lobbyId)) return;

    // The player chose to leave; never re-join while that navigation is pending.
    if (useGameState.getState().isLeavingLobby) return;

    const code = lobbyId.toUpperCase();
    // Neither a stored snapshot nor a lobby left in the store proves that this
    // socket is in the lobby: a fresh load of /play and a socket replaced while
    // on /play both leave a dead copy behind.
    const bound = useWebSocket.getState().boundLobbyId === code;

    // Try reconnection with token first (preserves avatar)
    if (!bound && !isAttemptingJoin && getReconnectToken() && reconnectToLobby(code)) {
      // Connection will be handled via lobby_sync event
      setIsAttemptingJoin(true);
      return;
    }

    // If already in this lobby, nothing to do
    if (currentLobbyId === code) return;

    // Prevent duplicate joins
    if (isAttemptingJoin) return;

    // Phase 41-02: this socket is in the lobby already (the host just created
    // it, or the player just joined or is reconnecting). Show the snapshot
    // useWebSocket keeps; without it, wait, lobby_sync is on its way. A
    // join_lobby here would mint a phantom self (41-RESEARCH.md).
    if (bound) {
      const snapshot = useWebSocket.getState().lastLobbySnapshot;
      if (snapshot && snapshot.lobby.id === code) {
        useGameState.getState().setLobby(snapshot.lobby);
        if (snapshot.player) useGameState.getState().setPlayer(snapshot.player);
      }
      return;
    }

    setIsAttemptingJoin(true);

    // Fall back to join_lobby (new player, needs avatar selection)
    const savedName = PlayerNameStorage.loadName();
    if (savedName) {
      fadeOutMenuMusic();
      emit('join_lobby', {
        lobbyId: code,
        playerName: nameForJoin(code, savedName)
      });
    } else {
      // No saved name — route to /play with the lobby code preserved as
      // a query param. MenuPage detects ?join=CODE on mount and pre-opens
      // the LobbyJoin form with the lobby ID filled in, so the user just
      // enters their name once and joins. Without the query param, fresh
      // users hitting /join/CODE links would be stranded on /play with
      // no way back into the lobby they came for.
      // The form only takes codes. Any other id is a recurring room's name.
      const isCode = /^[A-Z0-9]{6}$/i.test(lobbyId);
      // Replaced, so Back doesn't return here and get forwarded again.
      navigate(
        isCode ? `/play?join=${code}` : `/room/${encodeURIComponent(lobbyId.toLowerCase())}`,
        { replace: true },
      );
    }
    // Rejoin logic depends on URL lobbyId + socket presence; setters/handlers read latest via closure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lobbyId, socket, currentLobbyId, isAttemptingJoin, removal]);

  // Setup game-specific WebSocket event listeners
  useEffect(() => {
    if (!socket) return;

    const onLobbyCreated: ServerToClientEvents['lobby_created'] = ({ lobby, inviteLink }) => {
      useGameState.getState().setLobby(lobby);
      useGameState.getState().setInviteLink(inviteLink);
      const host = lobby.players.find(p => p.isHost);
      if (host) useGameState.getState().setPlayer(host);
      LastLobbyStorage.saveLastLobby(lobby.id, lobby.name);
      setIsAttemptingJoin(false);
      // Host goes through avatar selection - current phase will render
    };
    socket.on('lobby_created', onLobbyCreated);

    const onLobbyJoined: ServerToClientEvents['lobby_joined'] = ({ lobby, player }) => {
      useGameState.getState().setLobby(lobby);
      useGameState.getState().setPlayer(player);
      LastLobbyStorage.saveLastLobby(lobby.id, lobby.name);
      setIsAttemptingJoin(false);
      // Player will go through avatar selection
    };
    socket.on('lobby_joined', onLobbyJoined);

    const onLobbySync: ServerToClientEvents['lobby_sync'] = ({ lobby, yourPlayer }) => {
      useGameState.getState().setLobby(lobby);
      useGameState.getState().setPlayer(yourPlayer);
      setIsAttemptingJoin(false);
      // Keep last-lobby in sync with the active snapshot so the three keys
      // cannot drift on transport upgrade or a late lobby_sync arrival.
      LastLobbyStorage.saveLastLobby(lobby.id, lobby.name);
      // Lobby phase will render based on server state
    };
    socket.on('lobby_sync', onLobbySync);

    const onReconnectResponse: ServerToClientEvents['reconnect_response'] = ({ result, message, newHost }) => {
      if (result === 'removed') {
        const { removal: removed, boundLobbyId } = useWebSocket.getState();
        // RemovedScreen says what happened; nothing else may.
        if (removed) {
          setIsAttemptingJoin(false);
          return;
        }
        // useWebSocket has asked again with another tab's newer session.
        if (boundLobbyId) return;
      }
      if (result !== 'success') {
        // isAttemptingJoin stays set: the page is leaving, and clearing it
        // would let the auto-join effect send a join_lobby on the way out.

        // Belt-and-braces cleanup: useWebSocket already calls clearSession()
        // for every failure result, but doing it here too keeps GamePage's
        // navigation path coherent and ensures last-lobby is wiped before
        // routing back to MenuPage. Show a single user-facing toast.
        clearSession();

        if (result === 'lobby_closed') {
          toast.error('Lobby no longer exists');
        } else if (
          result === 'invalid_token' ||
          result === 'removed' ||
          result === 'grace_expired' ||
          result === 'server_error'
        ) {
          // Note: ReconnectResult does not include 'lobby_not_found' — server
          // emits that as a game_error message instead (handled below).
          toast.error('Your previous session expired.', {
            description: message || undefined,
            duration: 4000,
          });
        }
        navigate('/play', { replace: true });
      } else if (newHost) {
        toast.info(`${newHost} became the host while you were disconnected.`, {
          duration: 5000,
          icon: '👑'
        });
      }
    };
    socket.on('reconnect_response', onReconnectResponse);

    // Phase 42-02b Task 2: deleted deprecated `lobby_updated` handler
    // (formerly here at lines 188-219). State updates now flow through
    // fine-grained handlers in client/src/lib/socket/eventHandlers.ts.
    // BattleScreen remount logic moved to session:phase_changed (entry to
    // 'battle') and session:ticket_advanced (mid-battle ticket change),
    // driven by useGameState.requestBattleRemount().

    // Phase 45-05B L6: legacy `avatar_selected` handler removed; the
    // session:avatar_selected handler in eventHandlers.ts already does the
    // same hasSelectedAvatar flip on lobby + currentPlayer.

    const onBattleStarted: ServerToClientEvents['battle_started'] = ({ lobby, boss }) => {
      useGameState.getState().setLobby(lobby);
      // A countdown tick can arrive after the phase change that cleared it.
      useGameState.getState().setCountdown(null);
      // Simple lobbies start a round with no boss (Phase 56).
      if (boss) useGameState.getState().setBoss(boss);
    };
    socket.on('battle_started', onBattleStarted);

    // Phase 45-05B L4/L5: legacy boss_attacked / boss_healed handlers removed;
    // combat:boss_damaged + combat:boss_healed in eventHandlers.ts now mirror
    // health to both currentBoss and currentLobby.boss.

    const onQuestAbandoned: ServerToClientEvents['quest_abandoned'] = ({ lobby }) => {
      useGameState.getState().setLobby(lobby);
    };
    socket.on('quest_abandoned', onQuestAbandoned);

    const onGameError: ServerToClientEvents['game_error'] = ({ message, code }) => {
      // WR-02: any rejection (rate_limited, invalid_payload, game_mode_*) ends a pending mode switch.
      failGameModeRequest();
      const lobbyMissing = message.toLowerCase().includes('lobby not found');

      // The removed player's screen says its own errors. Only a closed lobby
      // sends them away.
      if (removedFrom(useWebSocket.getState().removal, lobbyIdRef.current)) {
        if (lobbyMissing) {
          toast.error('Lobby no longer exists');
          LastLobbyStorage.clearLastLobby();
          navigate('/play', { replace: true });
        }
        return;
      }

      useGameState.getState().setError(message);
      // Coded errors (e.g. a downed player's rejected attacks) reuse one toast
      // per code, so repeats replace it instead of stacking.
      // A refused revive tap on a phone says it in its own words (D-09).
      // A player who came back before the removal is good news, not an error.
      if (code === ITEM_REFUSED_CODE) {
        // D-14: the same id as the item's own toasts, so there is only ever one.
        toast.error(message, { id: 'item', duration: 2500 });
      } else if (code === 'target_online') {
        toast.info(message, { id: `game-error-${code}` });
      } else if (!claimReviveRefusal(message)) {
        toast.error(message, code ? { id: `game-error-${code}` } : undefined);
      }
      setTimeout(() => useGameState.getState().setError(null), 100);

      if (lobbyMissing) {
        LastLobbyStorage.clearLastLobby();
        // Leave isAttemptingJoin set: clearing it re-ran the auto-join effect
        // before the navigation landed, re-emitting join_lobby for the missing
        // lobby in a loop (a toast per attempt, until the rate limiter
        // tripped). The page is leaving, and its state goes with it.
        navigate('/play', { replace: true });
      }
    };
    socket.on('game_error', onGameError);

    const onHostTransferred: ServerToClientEvents['host_transferred'] = ({ oldHostId: _oldHostId, newHostId, newHostName, reason: _reason }) => {
      const cp = currentPlayerRef.current;
      if (cp?.id === newHostId) {
        toast.success('You are now the host', {
          duration: 5000,
          icon: '👑'
        });
      } else {
        toast.info(`${newHostName} is now the host`, {
          duration: 5000,
          icon: '👑'
        });
      }
    };
    socket.on('host_transferred', onHostTransferred);

    // D-15/D-18: role toasts. State itself is handled in eventHandlers.ts.
    const onCoHostsChanged: ServerToClientEvents['session:co_hosts_changed'] = ({ changedPlayerId, added }) => {
      const cp = currentPlayerRef.current;
      if (!cp) return;
      if (changedPlayerId === cp.id) {
        toast.info(added ? 'You are now a co-host' : 'You are no longer a co-host', { duration: 5000 });
      } else if (added && cp.isHost) {
        const target = currentLobbyRef.current?.players.find(p => p.id === changedPlayerId);
        if (target) toast.success(`${target.name} is now a co-host`, { duration: 5000 });
      }
    };
    socket.on('session:co_hosts_changed', onCoHostsChanged);

    // State merge lives in eventHandlers.ts. Only update_game_mode puts gameMode
    // on this event, so hydrate/reconnect never toasts; the fixed id stops a
    // replayed event from stacking a second toast.
    const onSettingsUpdated: ServerToClientEvents['session:settings_updated'] = (data) => {
      if (!data.gameMode) return;
      const label = data.gameMode === 'simple' ? 'Simple' : 'Battle';
      const title = data.changedByName
        ? `${data.changedByName} switched to ${label} mode`
        : `The game mode changed to ${label}`;
      toast(title, {
        id: 'game-mode-switched',
        description: 'Ready was cleared. Ready up again.',
        duration: 5000,
      });
    };
    socket.on('session:settings_updated', onSettingsUpdated);

    // D-08: only a removal carries a name; leaving stays silent. The fixed id
    // stops a replayed event from stacking a second toast.
    const onPlayerLeft: ServerToClientEvents['session:player_left'] = ({ playerId, removedName }) => {
      if (!removedName || useWebSocket.getState().removal) return;
      toast.info(`${removedName} was offline and has been removed.`, {
        id: `player-removed-${playerId}`,
        duration: 5000,
      });
    };
    socket.on('session:player_left', onPlayerLeft);

    return () => {
      // Remove only GamePage's own listeners. A bare socket.off(event) strips
      // every listener for that event, including App's synced state handlers
      // (session:co_hosts_changed), useWebSocket's lobby_sync and the
      // game_error listeners in useAbilities / usePendingRequestRecovery.
      // The socket outlives GamePage, so those must survive an unmount.
      socket.off('lobby_created', onLobbyCreated);
      socket.off('lobby_joined', onLobbyJoined);
      socket.off('lobby_sync', onLobbySync);
      socket.off('reconnect_response', onReconnectResponse);
      socket.off('battle_started', onBattleStarted);
      socket.off('quest_abandoned', onQuestAbandoned);
      socket.off('game_error', onGameError);
      socket.off('host_transferred', onHostTransferred);
      socket.off('session:co_hosts_changed', onCoHostsChanged);
      socket.off('session:settings_updated', onSettingsUpdated);
      socket.off('session:player_left', onPlayerLeft);
    };
    // Listener registration depends only on `socket` and the static `navigate`.
    // Handlers read latest currentLobby / currentPlayer / lastGamePhase via
    // refs, so the effect never tears down on those state changes — closing
    // the lobby_sync teardown-during-emit race that produced snapshot drift.
  }, [socket, navigate]);

  // Render appropriate component based on server-driven game phase
  const renderGamePhase = () => {
    if (!hasLobby) {
      return (
        <div className="flex items-center justify-center min-h-screen p-6">
          <div className="retro-card text-center">
            <h2 className="text-xl font-bold mb-4">Connecting to Lobby...</h2>
            <div className="animate-spin w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full mx-auto"></div>
          </div>
        </div>
      );
    }

    const phase = lobbyPhase as GamePhase;

    // Per-player avatar gate. As of 2026-05-15, `lobby.gamePhase` is no
    // longer driven into 'avatar_selection' on the server — the legacy
    // `GameState.startGame` path was dead code. Each player independently
    // sees AvatarSelection before the Lobby view based on their own
    // `hasSelectedAvatar` flag, regardless of the lobby's shared phase.
    // This satisfies the UX expectation that you pick your class before
    // you ever see the lobby while keeping host actions (ticket import,
    // settings) unblocked once the host picks. See
    // .planning/debug/resolved/avatar-selection-skipped.md.
    // The phase === 'avatar_selection' branch is kept as a fallback in
    // case any external integration sets that phase explicitly, but it
    // should not fire in normal play.
    const needsAvatarSelection = needsAvatarSelectionFlag;
    if (needsAvatarSelection || phase === 'avatar_selection') {
      return (
        <Suspense fallback={<GameLoadingFallback />}>
          <AvatarSelection />
        </Suspense>
      );
    }

    if (phase === 'lobby') {
      return (
        <Suspense fallback={<GameLoadingFallback />}>
          <Lobby />
        </Suspense>
      );
    }

    if (phase === 'next_level') {
      if (isSimple) {
        return renderEndScreen(
          <TicketCompleteScreen key={`ticket-complete-${completedTicketCount}`} abandonLabel="End Session" />,
          phase
        );
      }
      return renderEndScreen(
        <TicketCompleteScreen
          key={`ticket-complete-${completedTicketCount}`}
          art={<BattleTicketArt />}
          headline={<BattleTicketHeadline />}
        />,
        phase
      );
    }

    if (phase === 'victory') {
      if (isSimple) {
        return renderEndScreen(
          <VictoryScreen
            report={
              <>
                <SimpleReport />
                <ThrowTitleCard />
              </>
            }
          />,
          phase
        );
      }
      return renderEndScreen(
        <VictoryScreen
          art={<BattleVictoryArt />}
          headline={<BattleVictoryHeadline />}
          subhead={<BattleVictorySubhead />}
          report={<BattleReport title="Battle Report" />}
        />,
        phase
      );
    }

    if (phase === 'game_over') {
      if (isSimple) {
        return renderEndScreen(
          <GameOverScreen
            headline={<p className="text-sm text-gray-300">The host ended the session</p>}
            report={
              <>
                <SimpleReport />
                <ThrowTitleCard />
              </>
            }
          />,
          phase
        );
      }
      return renderEndScreen(
        <GameOverScreen
          art={<BattleDefeatArt />}
          headline={<BattleDefeatHeadline />}
          report={<BattleReport title="Session Stats" />}
        />,
        phase
      );
    }

    if (['battle', 'scoring', 'reveal', 'discussion'].includes(phase)) {
      // Simple lobbies never mount BattleScreen or show the battle splash.
      if (isSimple) {
        return (
          <Suspense fallback={<GameLoadingFallback />}>
            <ErrorBoundary
              resetKey={phase}
              fallback={
                <div className="retro-container bg-gray-900 flex items-center justify-center h-screen">
                  <div className="text-center text-sm text-red-400">
                    Something went wrong showing this screen. Reload the page to rejoin the game.
                  </div>
                </div>
              }
            >
              <SimpleScreen key={`simple-${currentTicketId || 'none'}`} />
            </ErrorBoundary>
          </Suspense>
        );
      }

      if (isBattleUnmounting) {
        return (
          <div className="retro-container bg-gray-900 flex items-center justify-center h-screen">
            <div className="text-center">
              <div className="text-xl font-bold text-cyan-400 mb-4">⚡ Entering Battle...</div>
              <div className="text-sm text-gray-400">Preparing combat systems...</div>
            </div>
          </div>
        );
      }

      return (
        <Suspense fallback={<GameLoadingFallback />}>
          <ErrorBoundary
            resetKey={phase}
            fallback={
              <div className="retro-container bg-gray-900 flex items-center justify-center h-screen">
                <div className="text-center">
                  <div className="text-xl font-bold text-red-400 mb-4">⚡ Battle System Recovered</div>
                  <div className="text-sm text-gray-400">Combat systems automatically restored</div>
                </div>
              </div>
            }
          >
            <BattleScreen
              key={`battle-${battleRemountKey}-${phase}-${currentTicketId || 'none'}`}
            />
          </ErrorBoundary>
        </Suspense>
      );
    }

    return (
      <div className="flex items-center justify-center min-h-screen p-6">
        <div className="retro-card text-center">
          <h2 className="text-xl font-bold mb-4">Unknown Game Phase: {phase}</h2>
        </div>
      </div>
    );
  };

  return (
    <>
      <PageMeta meta={getGameMeta(lobbyName)} />
      {removedHere ? (
        <RemovedScreen lobbyId={removedHere.lobbyId} playerName={removedHere.playerName} />
      ) : (
        <>
          {renderGamePhase()}
          <TutorialOverlay />
          <BossIntroCard />
          <YoutubeAudioPlayer />
        </>
      )}
      <ItemAnnouncer />
      <QualityRuntime />
    </>
  );
}
