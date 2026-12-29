import { create } from 'zustand';
import { io, Socket } from 'socket.io-client';
import { LobbySnapshot, ReconnectResponse, LobbySync, ClientToServerEvents, ServerToClientEvents } from '@shared/gameEvents';
import { useProgression } from './useProgression';
import { useClassMastery } from './useClassMastery';
import { useGameState } from './useGameState';
import { useThrowPrefs } from '@/lib/settings/throwPrefs';
import { toast } from 'sonner';
import {
  loadSession,
  saveSession,
  clearSession,
  decodeReconnectToken,
  RECONNECT_TOKEN_KEY,
  LOBBY_SNAPSHOT_KEY,
} from '@/lib/utils/sessionStorage';
import { clearRejoinName, rememberRejoinName } from '@/lib/utils/rejoinNameStorage';

// Re-export the storage keys so any external importer that previously read
// them off useWebSocket.tsx continues to work without modification.
export { RECONNECT_TOKEN_KEY, LOBBY_SNAPSHOT_KEY };

/** How long an abandoned socket stays open so that its leave_lobby gets handled. */
const ABANDONED_SOCKET_CLOSE_MS = 30_000;

type ConnectionStatus = 'connected' | 'disconnected' | 'reconnecting' | 'failed';

interface ReconnectionState {
  status: ConnectionStatus;
  attempt: number;
  maxAttempts: number;
  nextRetryIn: number; // seconds
  retryTimeout?: NodeJS.Timeout;
  graceExpiresAt?: number; // timestamp
}

interface WebSocketState {
  socket: Socket<ServerToClientEvents, ClientToServerEvents> | null;
  isConnected: boolean;
  reconnection: ReconnectionState;
  lastLobbySnapshot: LobbySnapshot | null;
  heartbeatInterval: NodeJS.Timeout | null; // Keeps connection alive against infrastructure timeouts
  /**
   * Set when the server says this player was removed while offline. Only a
   * join (lobby_joined, lobby_sync) clears it: until then nothing may join that
   * lobby again on its own.
   */
  removal: { lobbyId: string; playerName: string } | null;
  /**
   * The lobby this socket is in, or has just asked to come back to. A stored
   * snapshot or a lobby left in the game store proves neither.
   */
  boundLobbyId: string | null;

  // Core connection methods
  connect: () => void;
  /**
   * Close the socket. By default this also forgets the stored lobby session
   * (reconnect token, snapshot, last lobby). Pass `keepSession: true` when the
   * socket is only being torn down to be rebuilt, so the next connect can
   * still rejoin as the same player.
   */
  disconnect: (options?: { keepSession?: boolean }) => void;
  emit: (event: string, data?: unknown) => void;
  /** Take back a join that may still be unanswered, and move to a new socket. */
  abandonJoin: () => void;

  // Reconnection methods
  attemptReconnection: () => void;
  manualRetry: () => void;
  clearReconnectionState: () => void;
  storeLobbySnapshot: (snapshot: LobbySnapshot) => void;
  getReconnectToken: () => string | null;
  reconnectToLobby: (expectedLobbyId?: string) => boolean; // Returns true if reconnect attempt was made
}

/**
 * True when the page at `pathname` is the stored lobby's game page (/game/<lobbyId>).
 * Gates the automatic reconnect-on-connect: localStorage is shared by every tab of the
 * browser, so without it a second tab opened on the menu reconnected as the first tab's
 * player and the two tabs swapped identities.
 */
export function shouldAutoReconnect(lobbyId: string, pathname: string): boolean {
  const match = /^\/game\/([^/]+)\/?$/i.exec(pathname);
  return !!match && decodeURIComponent(match[1]).toUpperCase() === lobbyId.toUpperCase();
}

// Token-only read helper kept for back-compat (getReconnectToken consumers).
// All session writes go through saveSession (atomic three-key write); the legacy
// per-key helpers were removed in Phase 41-01.
const getStoredReconnectToken = (): string | null => {
  try {
    return localStorage.getItem(RECONNECT_TOKEN_KEY);
  } catch {
    return null;
  }
};

/**
 * The token this socket last sent. The stored one is shared by every tab, so
 * another tab can clear or replace it before the answer arrives.
 */
let sentToken: string | null = null;

/**
 * Lazy initializer for `lastLobbySnapshot`. On cold mount, read all three
 * session keys; if coherent, hydrate from the stored snapshot. If incoherent
 * (drift, missing key, mismatched lobbyId, corrupted JSON), clear all three
 * so the next reconnect attempt starts from a clean slate.
 */
const initialLobbySnapshot = (): LobbySnapshot | null => {
  try {
    const session = loadSession();
    if (session.coherent && session.snapshot) {
      return session.snapshot;
    }
    if (session.lastLobby || session.snapshot || session.token) {
      // Partial / drifted state — wipe so we don't try to reconnect with it.
      clearSession();
    }
  } catch {
    // Defensive: never block module init on a localStorage read.
  }
  return null;
};

export const useWebSocket = create<WebSocketState>((set, get) => ({
  socket: null,
  isConnected: false,
  reconnection: {
    status: 'disconnected',
    attempt: 0,
    maxAttempts: 12, // Up to ~13 minutes of retries
    nextRetryIn: 0
  },
  lastLobbySnapshot: initialLobbySnapshot(),
  heartbeatInterval: null,
  removal: null,
  boundLobbyId: null,

  connect: () => {
    set({ boundLobbyId: null });
    sentToken = null;

    // Clean up existing socket if any
    const existingSocket = get().socket;
    if (existingSocket) {
      // Clean up existing socket before reconnection
      existingSocket.removeAllListeners();
      existingSocket.disconnect();
    }
    
    // Clear any existing heartbeat
    const existingHeartbeat = get().heartbeatInterval;
    if (existingHeartbeat) {
      clearInterval(existingHeartbeat);
      set({ heartbeatInterval: null });
    }

    const socket = io(window.location.origin, {
      transports: ['websocket', 'polling'], // Allow fallback to polling if WebSocket unavailable
      timeout: 45000,
      reconnection: false, // Disable automatic reconnection, we handle it ourselves
      path: '/socket.io/',
      upgrade: true, // Allow upgrading transport
      rememberUpgrade: true, // Remember successful upgrade
      // Increase ping/pong timeout to match server
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      randomizationFactor: 0.5,
      forceNew: false,
    });

    socket.on('connect', () => {
      // Connected to server successfully
      set({
        isConnected: true,
        reconnection: {
          status: 'connected',
          attempt: 0,
          maxAttempts: 12,
          nextRetryIn: 0
        }
      });

      // Clear any existing retry timeout
      const { reconnection } = get();
      if (reconnection.retryTimeout) {
        clearTimeout(reconnection.retryTimeout);
      }

      // Start heartbeat to prevent infrastructure timeouts (~2min idle limit on proxies)
      const { heartbeatInterval } = get();
      if (heartbeatInterval) {
        clearInterval(heartbeatInterval);
      }
      const newHeartbeat = setInterval(() => {
        socket.emit('client_heartbeat');
      }, 25000); // Every 25 seconds - office networks often have 30-60s proxy timeouts
      set({ heartbeatInterval: newHeartbeat });

      // Attempt auto-reconnection if we have a coherent stored session.
      // The snapshot is hydrated from localStorage on cold load (no longer
      // null), and we route through reconnectToLobby with the snapshot's
      // lobbyId as the guard so the token cannot mis-target.
      // Only from that lobby's own page: another tab of this browser shares the stored
      // session, and a fresh tab on the menu must not take over the first tab's player.
      const { lastLobbySnapshot } = get();
      if (
        lastLobbySnapshot &&
        shouldAutoReconnect(lastLobbySnapshot.lobby.id, window.location.pathname)
      ) {
        get().reconnectToLobby(lastLobbySnapshot.lobby.id);
      }
    });

    socket.on('disconnect', (reason) => {
      // Disconnected from server

      // Clear heartbeat when disconnected
      const { heartbeatInterval } = get();
      if (heartbeatInterval) {
        clearInterval(heartbeatInterval);
        set({ heartbeatInterval: null });
      }

      set({ isConnected: false });

      // Check if this disconnect is from a planned server shutdown
      const currentReconnection = get().reconnection;
      if (currentReconnection.graceExpiresAt && Date.now() < currentReconnection.graceExpiresAt) {
        // Planned shutdown - don't trigger reconnection, it's already scheduled
        return;
      }

      // Only attempt reconnection for unexpected disconnects
      if (reason === 'io server disconnect') {
        // Server initiated disconnect - don't retry
        set(state => ({
          reconnection: { ...state.reconnection, status: 'failed' }
        }));
      } else if (reason === 'transport close' || reason === 'transport error' || reason === 'ping timeout') {
        // Network issues - always retry
        const { attemptReconnection } = get();
        attemptReconnection();
      } else {
        // Other client issues - attempt reconnection
        const { attemptReconnection } = get();
        attemptReconnection();
      }
    });

    socket.on('connect_error', (error) => {
      console.error('Connection error:', error);
      set({ isConnected: false });
      
      const { attemptReconnection } = get();
      attemptReconnection();
    });

    // These run before the pages' own listeners. LobbyJoin navigates on
    // lobby_joined, so GamePage can mount before lobby_sync arrives.
    socket.on('lobby_created', ({ lobby }) => set({ boundLobbyId: lobby.id }));
    // A joined socket is in a lobby again, so a removal is over. Waiting for
    // lobby_sync would show the removed screen on a game page opened by a join form.
    socket.on('lobby_joined', ({ lobby }) => set({ boundLobbyId: lobby.id, removal: null }));

    // Reconnection event handlers
    socket.on('lobby_sync', (lobbySync: LobbySync) => {
      // Atomically write all three session keys so they cannot drift.
      const snapshot: LobbySnapshot = {
        lobby: lobbySync.lobby,
        player: lobbySync.yourPlayer,
        timestamp: Date.now(),
        reconnectToken: lobbySync.reconnectToken,
      };
      saveSession({
        lobbyId: lobbySync.lobby.id,
        lobbyName: lobbySync.lobby.name,
        playerName: lobbySync.yourPlayer.name,
        snapshot,
        token: lobbySync.reconnectToken,
      });
      set({ lastLobbySnapshot: snapshot, boundLobbyId: lobbySync.lobby.id, removal: null });
      clearRejoinName();

      // lobby_sync names this socket's own player, so set it here, not only in
      // GamePage. A joiner gets lobby_sync while LobbyJoin is navigating to
      // /game/:id, before GamePage has registered its listener; system:full_state
      // then loads the lobby, so GamePage's auto-join sees "already in this
      // lobby" and never sets the player. Without this the joiner has no
      // currentPlayer: no avatar selection, an empty battle screen, no vote.
      useGameState.getState().setPlayer(lobbySync.yourPlayer);

      // The server keeps the throw opt-out apart from the lobby, so tell it on
      // every way in (create, join, reconnect). Sent for true as well: a player
      // who opted back in while disconnected must be corrected too (D-20).
      get().emit('set_throw_preference', { allowThrows: useThrowPrefs.getState().allowThrows });

      // Clear reconnection state since we're successfully synced
      set(state => ({
        reconnection: { ...state.reconnection, status: 'connected', attempt: 0 }
      }));
    });

    socket.on('reconnect_response', (response: ReconnectResponse) => {
      if (response.result === 'success') {
        set(state => ({
          reconnection: { ...state.reconnection, status: 'connected', attempt: 0 }
        }));
        toast.info('Reconnected!', {
          description: 'You have rejoined the session',
          duration: 2500,
          id: 'reconnected',
        });
        return;
      }

      if (response.result === 'removed') {
        // Read the token before the session, and with it the token, goes.
        const stored = getStoredReconnectToken();
        const asked = sentToken ?? stored;
        const decoded = asked ? decodeReconnectToken(asked) : null;
        if (decoded) {
          const { lobbyId, playerName } = decoded;
          const other = stored && stored !== asked ? decodeReconnectToken(stored) : null;
          // Another tab has rejoined since this one asked: follow its session.
          if (other?.lobbyId === lobbyId && get().reconnectToLobby(lobbyId)) return;
          rememberRejoinName(lobbyId, playerName);
          // A session for another game belongs to the other tab.
          if (!other) clearSession();
          // removal before the lobby is cleared, so GamePage's auto-join never
          // sees an empty lobby without it.
          set(state => ({
            removal: { lobbyId, playerName },
            boundLobbyId: null,
            lastLobbySnapshot: null,
            reconnection: { ...state.reconnection, status: 'connected', attempt: 0 }
          }));
          useGameState.getState().clearAll();
          return;
        }
      }

      // All failure results (invalid_token, grace_expired, server_error,
      // lobby_closed, lobby_not_found) clear the full session so the three
      // localStorage keys cannot drift apart on the next attempt.
      //
      // Phase 44 (CONTEXT.md "Active-game interruption is ACCEPTED"):
      // After a blue-green deploy swap, the new color has empty in-process
      // SessionManager Maps so reconnect_with_token resolves to one of these
      // failure modes. Surface a user-visible toast (not a silent clear) so
      // the user understands why their lobby evaporated and routes cleanly
      // back to /play. id 'reconnect-stale' makes the toast idempotent
      // against sonner's duplicate-suppression.
      // Downgraded to warn: the failure is expected after a blue-green
      // deploy swap (or token expiry) and is fully handled by the
      // toast + clearSession path below — not a real error.
      console.warn('Reconnection failed:', response.message);
      toast.warning('Lobby session ended', {
        description: 'Your previous lobby is no longer available. Start or join a new one.',
        id: 'reconnect-stale',
        duration: 5000,
      });
      clearSession();
      set(state => ({
        reconnection: { ...state.reconnection, status: 'failed' },
        lastLobbySnapshot: null,
        boundLobbyId: null
      }));
    });

    socket.on('connection_lost', () => {
      set(state => ({
        reconnection: { ...state.reconnection, status: 'reconnecting' }
      }));
    });

    socket.on('server_shutdown', (data: { message: string; reconnectDelayMs: number }) => {
      // Show user-facing notification with shutdown info
      toast.warning(data.message || 'Server shutting down for maintenance', {
        duration: data.reconnectDelayMs || 30000,
        description: `The server will be back shortly. Auto-reconnect in ${Math.round((data.reconnectDelayMs || 30000) / 1000)} seconds.`,
        id: 'server-shutdown', // Prevent duplicate toasts
      });

      // Set a special state to suppress automatic reconnection attempts
      // The disconnect event will fire after this, but we don't want it to trigger
      // the normal reconnection flow since this is a planned shutdown
      set(state => ({
        reconnection: {
          ...state.reconnection,
          status: 'disconnected',
          graceExpiresAt: Date.now() + (data.reconnectDelayMs || 30000),
        }
      }));

      // Schedule a reconnection after the server's suggested delay
      const reconnectTimeout = setTimeout(() => {
        const { connect: reconnect } = get();
        reconnect();
      }, data.reconnectDelayMs || 30000);

      // Store timeout so it can be cleared on manual disconnect
      set(state => ({
        reconnection: {
          ...state.reconnection,
          retryTimeout: reconnectTimeout,
        }
      }));
    });

    socket.on('reconnect_attempt', ({ attempt, maxAttempts, nextRetryIn }) => {
      set(state => ({
        reconnection: {
          ...state.reconnection,
          attempt,
          maxAttempts,
          nextRetryIn,
          status: 'reconnecting'
        }
      }));
    });

    // Progression event handlers
    // Phase 45-05B L12: `timestamp` is guaranteed by ClientEventEmitter; the
    // `|| Date.now()` fallbacks were defensive against a shape that never ships.
    socket.on('progression:xp_awarded', (data) => {
      const { currentPlayer } = useGameState.getState();
      if (data.playerId === currentPlayer?.id) {
        useProgression.getState().handleXPAwarded({
          playerId: data.playerId,
          amount: data.amount,
          source: data.source,
          newTotal: data.newTotal,
          timestamp: data.timestamp,
        });
      }
    });

    socket.on('progression:level_up', (data) => {
      const { currentPlayer } = useGameState.getState();
      if (data.playerId === currentPlayer?.id) {
        useProgression.getState().handleLevelUp({
          playerId: data.playerId,
          oldLevel: data.oldLevel,
          newLevel: data.newLevel,
          timestamp: data.timestamp,
        });
      }
    });

    socket.on('progression:sync', (data) => {
      const { currentPlayer } = useGameState.getState();
      if (data.playerId === currentPlayer?.id) {
        useProgression.getState().handleSync({
          playerId: data.playerId,
          totalXP: data.totalXP,
          currentLevel: data.currentLevel,
          timestamp: data.timestamp,
        });
      }
    });

    // Class mastery event handlers
    socket.on('class_mastery:xp_awarded', (data) => {
      const { currentPlayer } = useGameState.getState();
      if (currentPlayer && data.playerId === currentPlayer.id) {
        useClassMastery.getState().handleXPAwarded(data);
      }
    });

    socket.on('class_mastery:tier_up', (data) => {
      const { currentPlayer } = useGameState.getState();
      if (currentPlayer && data.playerId === currentPlayer.id) {
        useClassMastery.getState().handleTierUp(data);
      }
    });

    socket.on('class_mastery:sync', (data) => {
      const { currentPlayer } = useGameState.getState();
      if (currentPlayer && data.playerId === currentPlayer.id) {
        useClassMastery.getState().handleSync(data);
      }
    });

    set({ socket });
  },

  disconnect: (options) => {
    const { socket, reconnection, heartbeatInterval } = get();
    set({ boundLobbyId: null });

    // Clear any retry timeout
    if (reconnection.retryTimeout) {
      clearTimeout(reconnection.retryTimeout);
    }

    // Clear heartbeat
    if (heartbeatInterval) {
      clearInterval(heartbeatInterval);
    }

    if (socket) {
      // Detach our handlers first, as connect() does. Otherwise this
      // deliberate close fires the 'disconnect' handler, which schedules an
      // auto-reconnect that later replaces whatever socket exists by then.
      socket.removeAllListeners();
      socket.disconnect();
      set({ 
        socket: null, 
        isConnected: false,
        heartbeatInterval: null,
        reconnection: {
          status: 'disconnected',
          attempt: 0,
          maxAttempts: 8,
          nextRetryIn: 0
        }
      });
    }
    
    // A rebuild keeps the stored session: without the token the next page
    // load sends a bare join_lobby, and the server's same-name rule makes the
    // player a new "Name (2)".
    if (options?.keepSession) return;

    // Clear stored reconnection data atomically.
    clearSession();
    set({ lastLobbySnapshot: null });
  },

  attemptReconnection: () => {
    const { reconnection } = get();
    
    if (reconnection.status === 'reconnecting' || reconnection.attempt >= reconnection.maxAttempts) {
      return;
    }

    const attempt = reconnection.attempt + 1;
    const delay = Math.min(2000 * Math.pow(1.5, attempt - 1), 30000); // Exponential backoff, max 30s
    const nextRetryIn = Math.floor(delay / 1000);

    set(state => ({
      reconnection: {
        ...state.reconnection,
        status: 'reconnecting',
        attempt,
        nextRetryIn
      }
    }));

    const retryTimeout = setTimeout(() => {
      const { connect } = get();
      connect();
    }, delay);

    set(state => ({
      reconnection: { ...state.reconnection, retryTimeout }
    }));
  },

  manualRetry: () => {
    const { reconnection } = get();
    
    // Clear any existing timeout
    if (reconnection.retryTimeout) {
      clearTimeout(reconnection.retryTimeout);
    }
    
    // Reset attempt counter for manual retry
    set(state => ({
      reconnection: { 
        ...state.reconnection, 
        attempt: 0, 
        status: 'reconnecting',
        retryTimeout: undefined 
      }
    }));
    
    // Attempt immediate reconnection
    const { connect } = get();
    connect();
  },

  clearReconnectionState: () => {
    const { reconnection, heartbeatInterval } = get();
    
    if (reconnection.retryTimeout) {
      clearTimeout(reconnection.retryTimeout);
    }
    
    if (heartbeatInterval) {
      clearInterval(heartbeatInterval);
    }
    
    clearSession();
    set({
      lastLobbySnapshot: null,
      heartbeatInterval: null,
      reconnection: {
        status: 'disconnected',
        attempt: 0,
        maxAttempts: 8,
        nextRetryIn: 0
      }
    });
  },

  storeLobbySnapshot: (snapshot: LobbySnapshot) => {
    // Thin wrapper retained for back-compat. Delegates to atomic saveSession
    // when token is available; otherwise stores the snapshot wrapper directly
    // so the lobbyId is still recoverable on read.
    try {
      const token = getStoredReconnectToken() ?? snapshot.reconnectToken;
      saveSession({
        lobbyId: snapshot.lobby.id,
        lobbyName: snapshot.lobby.name,
        playerName: snapshot.player.name,
        snapshot,
        token,
      });
      set({ lastLobbySnapshot: snapshot });
    } catch (error) {
      if (import.meta.env.DEV && localStorage.getItem('debug')) {
        console.warn('Failed to store lobby snapshot:', error);
      }
    }
  },

  emit: (event, data?) => {
    const { socket } = get();
    if (socket && socket.connected) {
      if (event === 'leave_lobby') set({ boundLobbyId: null });
      // Generic emit escape hatch — call sites bypass the typed event map.
      // Per-event Zod validation runs server-side. Cast narrows to
      // keyof ClientToServerEvents to satisfy Socket.IO's generic signature.
      type EventName = keyof ClientToServerEvents;
      if (data !== undefined) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        socket.emit(event as EventName, data as any);
      } else {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (socket.emit as any)(event as EventName);
      }
    } else {
      if (import.meta.env.DEV && localStorage.getItem('debug')) {
        console.warn(`Cannot emit ${String(event)}: socket not connected (socket: ${!!socket}, connected: ${socket?.connected})`);
      }
    }
  },

  abandonJoin: () => {
    const { socket } = get();
    if (!socket) return;
    // The server answers the join before it reads the leave. Nothing listens
    // here any more, so the late answer cannot bring the player back.
    socket.removeAllListeners();
    socket.emit('leave_lobby');
    // Not closed at once: the server drops what arrives together with a close.
    setTimeout(() => socket.disconnect(), ABANDONED_SOCKET_CLOSE_MS);
    // Taken out of the store first, so connect() does not close it.
    set({ socket: null, isConnected: false });
    get().connect();
  },

  getReconnectToken: () => {
    return getStoredReconnectToken();
  },

  reconnectToLobby: (expectedLobbyId?: string) => {
    const { socket, lastLobbySnapshot } = get();
    // The copy in memory stands in when another tab has cleared the shared token.
    const token =
      getStoredReconnectToken() ??
      (expectedLobbyId && lastLobbySnapshot?.lobby.id === expectedLobbyId
        ? lastLobbySnapshot.reconnectToken
        : null);

    if (!socket || !socket.connected || !token) {
      return false;
    }

    // LobbyId guard: if the caller knows which lobby it expects to rejoin
    // (e.g., the route's :lobbyId param), refuse to emit a token whose
    // payload's lobbyId disagrees. This prevents the wrong-lobby-rejoin
    // attempt that produced the duplicate-self / lost-host symptoms in
    // Phase 41 — see 41-RESEARCH.md.
    if (expectedLobbyId) {
      const decoded = decodeReconnectToken(token);
      if (!decoded || decoded.lobbyId !== expectedLobbyId) {
        clearSession();
        set({ lastLobbySnapshot: null });
        return false;
      }
    }

    set({ boundLobbyId: decodeReconnectToken(token)?.lobbyId ?? null });
    sentToken = token;
    socket.emit('reconnect_with_token', { reconnectToken: token });
    return true;
  }
}));
