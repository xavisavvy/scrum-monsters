import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { Lobby, Player, Boss, AttackAnimation } from '../gameTypes';
import { withTeamsDerived } from '../withTeamsDerived';
import type { ServerToClientEvents } from '@shared/gameEvents';

/** Per-player session stats from stats:session_summary, keyed by playerId. */
export type SessionSummaries = Parameters<ServerToClientEvents['stats:session_summary']>[0]['summaries'];
export type SessionSummaryView = SessionSummaries[string];

interface CountdownState {
  active: boolean;
  remainingSeconds: number;
  multiplier: number;
}

interface MinionClientState {
  playerId: string;
  hp: number;
  maxHp: number;
  isAlive: boolean;
}

interface TelegraphState {
  message: string;
  delayMs: number;
  targetId?: string;
  attackType?: string;
  visualEffect: string;
  bossType?: string;
}

export interface PendingDamageEvent {
  id: string;
  playerId: string;
  amount: number;
  position: { x: number; y: number };
  /** Phase 45-04: 'damage' (default) renders red `-N`; 'heal' renders green `+N`. */
  type?: 'damage' | 'heal';
}

/** Latest shield absorption on one player; `id` changes per hit so repeats re-trigger. */
export interface ShieldBlockEvent {
  id: string;
  amount: number;
}

/** Phase 45-04: peer-visible revival channel state, keyed by targetId. */
export interface RevivalSessionState {
  reviverId: string;
  targetId: string;
  /** 0-100; updated by combat:revival_progress; starts at 0 on combat:revival_started. */
  percent: number;
  /** Wall-clock the channel began; used by UI for an optimistic progress fallback. */
  startedAt: number;
  /** Channel duration as reported by combat:revival_started. */
  durationMs: number;
}

interface GameState {
  currentLobby: Lobby | null;
  currentPlayer: Player | null;
  currentBoss: Boss | null;
  attackAnimations: AttackAnimation[];
  inviteLink: string | null;
  error: string | null;
  countdown: CountdownState | null;
  minions: Map<string, MinionClientState>;
  telegraph: TelegraphState | null;
  bossPhase: number;
  bossPhaseMessage: string | null;
  bossEnraged: boolean;
  bossEnrageMessage: string | null;
  pendingDamageEvents: PendingDamageEvent[];
  /** Latest shield block per playerId, shown on that player's avatar (combat:shield_absorbed). */
  shieldBlocks: Record<string, ShieldBlockEvent>;
  /** Phase 45-04: active revival channels keyed by targetId. */
  revivalSessions: Record<string, RevivalSessionState>;
  // Phase 42-02b Task 2: BattleScreen remount control. Ownership migrated out
  // of GamePage local state into the store so eventHandlers.ts (session:phase_changed
  // + session:ticket_advanced) can trigger the remount without prop drilling.
  battleRemountKey: number;
  isBattleUnmounting: boolean;
  /**
   * Latest stats:session_summary (sent on entering victory / game_over). Kept
   * in the store because the event arrives with the phase change, before the
   * victory or game-over screen mounts a listener of its own (v6.0 audit INT-5).
   */
  sessionSummaries: SessionSummaries | null;

  // Actions
  setLobby: (lobby: Lobby) => void;
  setPlayer: (player: Player) => void;
  setBoss: (boss: Boss) => void;
  setInviteLink: (link: string) => void;
  setError: (error: string | null) => void;
  addAttackAnimation: (animation: AttackAnimation) => void;
  removeAttackAnimation: (id: string) => void;
  setCountdown: (countdown: CountdownState | null) => void;
  addMinion: (minion: MinionClientState) => void;
  removeMinion: (playerId: string) => void;
  setTelegraph: (telegraph: TelegraphState) => void;
  clearTelegraph: () => void;
  setBossPhase: (phase: number, message: string, bossType: string) => void;
  setBossEnraged: (message: string) => void;
  addPendingDamage: (evt: PendingDamageEvent) => void;
  clearPendingDamage: (id: string) => void;
  showShieldBlock: (playerId: string, evt: ShieldBlockEvent) => void;
  // Phase 45-04: revival session control.
  upsertRevivalSession: (session: RevivalSessionState) => void;
  updateRevivalProgress: (targetId: string, percent: number) => void;
  clearRevivalSession: (targetId: string) => void;
  // Phase 42-02b Task 2: triggers a one-tick BattleScreen unmount/remount
  // (matches the previous GamePage behavior: 100ms unmount window so React
  // disposes the old <BattleScreen> tree before the new key mounts).
  requestBattleRemount: () => void;
  setSessionSummaries: (summaries: SessionSummaries | null) => void;
  clearAll: () => void;
}

export const useGameState = create<GameState>()(
  subscribeWithSelector((set, get) => ({
    currentLobby: null,
    currentPlayer: null,
    currentBoss: null,
    attackAnimations: [],
    inviteLink: null,
    error: null,
    countdown: null,
    minions: new Map(),
    telegraph: null,
    bossPhase: 1,
    bossPhaseMessage: null,
    bossEnraged: false,
    bossEnrageMessage: null,
    pendingDamageEvents: [],
    shieldBlocks: {},
    revivalSessions: {},
    battleRemountKey: 0,
    isBattleUnmounting: false,
    sessionSummaries: null,

    setLobby: (lobby) => set({ currentLobby: withTeamsDerived(lobby) }),
    
    setPlayer: (player) => set({ currentPlayer: player }),
    
    setBoss: (boss) => set({ currentBoss: boss }),
    
    setInviteLink: (link) => set({ inviteLink: link }),
    
    setError: (error) => set({ error }),
    
    addAttackAnimation: (animation) => {
      const { attackAnimations } = get();
      set({ attackAnimations: [...attackAnimations, animation] });
      
      // Remove animation after 2 seconds
      setTimeout(() => {
        get().removeAttackAnimation(animation.id);
      }, 2000);
    },
    
    removeAttackAnimation: (id) => {
      const { attackAnimations } = get();
      set({ attackAnimations: attackAnimations.filter(a => a.id !== id) });
    },

    setCountdown: (countdown) => set({ countdown }),

    addMinion: (minion) => {
      const { minions } = get();
      const newMinions = new Map(minions);
      newMinions.set(minion.playerId, minion);
      set({ minions: newMinions });
    },

    removeMinion: (playerId) => {
      const { minions } = get();
      const newMinions = new Map(minions);
      newMinions.delete(playerId);
      set({ minions: newMinions });
    },

    setTelegraph: (telegraph) => set({ telegraph }),

    clearTelegraph: () => set({ telegraph: null }),

    setBossPhase: (phase, message, _bossType) => {
      set({
        bossPhase: phase,
        bossPhaseMessage: message
      });
      // Auto-clear phase message after 2 seconds
      setTimeout(() => {
        set({ bossPhaseMessage: null });
      }, 2000);
    },

    setBossEnraged: (message) => {
      set({
        bossEnraged: true,
        bossEnrageMessage: message
      });
      // Auto-clear enrage message after 3 seconds
      setTimeout(() => {
        set({ bossEnrageMessage: null });
      }, 3000);
    },

    addPendingDamage: (evt) =>
      set((s) => ({ pendingDamageEvents: [...s.pendingDamageEvents, evt] })),

    clearPendingDamage: (id) =>
      set((s) => ({ pendingDamageEvents: s.pendingDamageEvents.filter((e) => e.id !== id) })),

    showShieldBlock: (playerId, evt) =>
      set((s) => ({ shieldBlocks: { ...s.shieldBlocks, [playerId]: evt } })),

    upsertRevivalSession: (session) =>
      set((s) => ({ revivalSessions: { ...s.revivalSessions, [session.targetId]: session } })),

    updateRevivalProgress: (targetId, percent) =>
      set((s) => {
        const existing = s.revivalSessions[targetId];
        if (!existing) return {};
        return { revivalSessions: { ...s.revivalSessions, [targetId]: { ...existing, percent } } };
      }),

    clearRevivalSession: (targetId) =>
      set((s) => {
        if (!s.revivalSessions[targetId]) return {};
        const next = { ...s.revivalSessions };
        delete next[targetId];
        return { revivalSessions: next };
      }),

    requestBattleRemount: () => {
      set({ isBattleUnmounting: true });
      setTimeout(() => {
        set((s) => ({
          battleRemountKey: s.battleRemountKey + 1,
          isBattleUnmounting: false,
        }));
      }, 100);
    },

    setSessionSummaries: (summaries) => set({ sessionSummaries: summaries }),

    clearAll: () => set({
      currentLobby: null,
      currentPlayer: null,
      currentBoss: null,
      attackAnimations: [],
      inviteLink: null,
      error: null,
      countdown: null,
      minions: new Map(),
      telegraph: null,
      bossPhase: 1,
      bossPhaseMessage: null,
      bossEnraged: false,
      bossEnrageMessage: null,
      pendingDamageEvents: [],
      shieldBlocks: {},
      revivalSessions: {},
      battleRemountKey: 0,
      isBattleUnmounting: false,
      sessionSummaries: null,
    })
  }))
);
