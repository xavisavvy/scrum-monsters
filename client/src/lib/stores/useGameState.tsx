import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { Lobby, Player, Boss, AttackAnimation } from '../gameTypes';
import { withTeamsDerived } from '../withTeamsDerived';
import type { ServerToClientEvents, ActiveEffectSnapshot } from '@shared/gameEvents';
import type { ActiveEffectType, PlayerDebuffType } from '@shared/abilityTypes';
import type { BossMechanicKind } from '@shared/bossTypes';
import type { GameMode } from '@shared/gameMode';
import type { ThrowTitle } from '@shared/throwableTypes';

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

/**
 * Phase 59 D-02/D-10: the warning for a boss mechanic. Its own field, so an
 * ordinary attack's telegraph can never replace or clear it.
 */
export interface SpecialWarning {
  id: string;
  kind: BossMechanicKind;
  targetIds: string[];
  percent: number;
  effectDurationMs: number;
  bossType: string;
}

/** Phase 59: latest SILENCED / DRAINED popup on one player; `id` changes per hit. */
export interface DebuffPopupEvent {
  id: string;
  type: PlayerDebuffType;
}

export interface PendingDamageEvent {
  id: string;
  playerId: string;
  amount: number;
  position: { x: number; y: number };
  /** Phase 45-04: 'damage' (default) renders red `-N`; 'heal' renders green `+N`. */
  type?: 'damage' | 'heal' | 'crit' | 'dodge';
}

/** Latest shield absorption on one player; `id` changes per hit so repeats re-trigger. */
export interface ShieldBlockEvent {
  id: string;
  amount: number;
}

/** Key under which boss effects live in `activeEffects`. */
export const BOSS_EFFECT_KEY = 'boss';
/** Backstop expiry for damage/heal numbers whose avatar never shows them. */
const PENDING_DAMAGE_TTL_MS = 3000;

/** Removes the shown special warning when its length is up. */
let specialWarningTimer: ReturnType<typeof setTimeout> | undefined;

/** Phase 54 D-12: latest dodge popup on one player; `id` changes per dodge. */
export interface DodgeEvent {
  id: string;
}

/** Phase 54 D-11: latest boss crit popup. */
export interface BossCritEvent {
  id: string;
  amount: number;
}

/** Phase 54 D-13/D-14: one active effect, timed on the client clock. */
export interface ActiveEffectState {
  effectType: ActiveEffectType;
  value: number;
  durationMs: number;
  /** Client clock: Date.now() - (durationMs - remainingMs). */
  startedAt: number;
  /** Client clock: Date.now() + remainingMs. */
  expiresAt: number;
}

interface EffectInput {
  effectType: ActiveEffectType;
  value: number;
  durationMs: number;
  remainingMs: number;
}

function toEffectState(e: EffectInput, now: number): ActiveEffectState {
  return {
    effectType: e.effectType,
    value: e.value,
    durationMs: e.durationMs,
    startedAt: now - (e.durationMs - e.remainingMs),
    expiresAt: now + e.remainingMs,
  };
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
  specialWarning: SpecialWarning | null;
  /** Phase 59: latest debuff popup per playerId. */
  debuffPopups: Record<string, DebuffPopupEvent>;
  bossPhase: number;
  bossPhaseMessage: string | null;
  bossEnraged: boolean;
  bossEnrageMessage: string | null;
  pendingDamageEvents: PendingDamageEvent[];
  /** Latest shield block per playerId, shown on that player's avatar (combat:shield_absorbed). */
  shieldBlocks: Record<string, ShieldBlockEvent>;
  /** Phase 54 D-12: latest dodge popup per playerId. */
  dodges: Record<string, DodgeEvent>;
  /** Phase 54 D-11: latest boss crit popup. */
  bossCrit: BossCritEvent | null;
  /** Phase 54 D-13/D-14: active effects keyed by playerId or BOSS_EFFECT_KEY. */
  activeEffects: Record<string, ActiveEffectState[]>;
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
  /** The most-hit title sent with the summaries (Phase 58 D-23); null when nobody was hit. */
  throwTitle: ThrowTitle | null;
  /** Game mode the host requested and the server has not yet confirmed (WR-02). */
  pendingGameMode: GameMode | null;
  /**
   * Set by the Leave Game flow before it navigates away. GamePage's auto-join
   * effect checks it so a phase change or store reset that lands while the
   * navigation is still pending can never re-join the lobby (WR-01). GamePage
   * clears the store (and with it this flag) when it unmounts.
   */
  isLeavingLobby: boolean;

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
  /** Shows a warning for `durationMs`, replacing any other special warning. */
  setSpecialWarning: (warning: SpecialWarning, durationMs: number) => void;
  /** Without an id, clears whichever warning is up; with one, only that warning. */
  clearSpecialWarning: (id?: string) => void;
  showDebuffPopup: (playerId: string, evt: DebuffPopupEvent) => void;
  setBossPhase: (phase: number, message: string, bossType: string) => void;
  setBossEnraged: (message: string) => void;
  addPendingDamage: (evt: PendingDamageEvent) => void;
  clearPendingDamage: (id: string) => void;
  showShieldBlock: (playerId: string, evt: ShieldBlockEvent) => void;
  showDodge: (playerId: string, evt: DodgeEvent) => void;
  showBossCrit: (evt: BossCritEvent) => void;
  /** Replaces any same-effectType entry under the key (D-07 refresh mirrored). */
  applyEffect: (key: string, effect: EffectInput) => void;
  expireEffect: (key: string, effectType: ActiveEffectType) => void;
  /** Replaces the whole map (late join / reconnect snapshot). */
  hydrateEffects: (effects: ActiveEffectSnapshot[]) => void;
  // Phase 45-04: revival session control.
  upsertRevivalSession: (session: RevivalSessionState) => void;
  updateRevivalProgress: (targetId: string, percent: number) => void;
  clearRevivalSession: (targetId: string) => void;
  // Phase 42-02b Task 2: triggers a one-tick BattleScreen unmount/remount
  // (matches the previous GamePage behavior: 100ms unmount window so React
  // disposes the old <BattleScreen> tree before the new key mounts).
  requestBattleRemount: () => void;
  setSessionSummaries: (summaries: SessionSummaries | null, throwTitle?: ThrowTitle) => void;
  setPendingGameMode: (mode: GameMode | null) => void;
  setLeavingLobby: (leaving: boolean) => void;
  clearAll: () => void;
}

/**
 * Whether the current player has voted this round, read from the lobby's
 * player list. Vote events (vote_cast, ticket_advanced) update that list;
 * `currentPlayer` is only refreshed by a full resync, so its
 * hasSubmittedScore goes stale (walkthrough 56, Stops 6 and 10).
 */
export const selectOwnHasSubmitted = (s: { currentLobby: Lobby | null; currentPlayer: Player | null }): boolean =>
  !!s.currentLobby?.players?.find((p) => p.id === s.currentPlayer?.id)?.hasSubmittedScore;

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
    specialWarning: null,
    debuffPopups: {},
    bossPhase: 1,
    bossPhaseMessage: null,
    bossEnraged: false,
    bossEnrageMessage: null,
    pendingDamageEvents: [],
    shieldBlocks: {},
    dodges: {},
    bossCrit: null,
    activeEffects: {},
    revivalSessions: {},
    battleRemountKey: 0,
    isBattleUnmounting: false,
    sessionSummaries: null,
    throwTitle: null,
    pendingGameMode: null,
    isLeavingLobby: false,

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

    setSpecialWarning: (warning, durationMs) => {
      clearTimeout(specialWarningTimer);
      set({ specialWarning: warning });
      specialWarningTimer = setTimeout(() => get().clearSpecialWarning(warning.id), durationMs);
    },

    clearSpecialWarning: (id) => {
      const current = get().specialWarning;
      if (!current || (id !== undefined && current.id !== id)) return;
      clearTimeout(specialWarningTimer);
      set({ specialWarning: null });
    },

    showDebuffPopup: (playerId, evt) =>
      set((s) => ({ debuffPopups: { ...s.debuffPopups, [playerId]: evt } })),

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

    addPendingDamage: (evt) => {
      set((s) => ({ pendingDamageEvents: [...s.pendingDamageEvents, evt] }));
      // The avatar clears its own numbers when they finish floating; this backstop drops
      // events for a player whose avatar is not on screen.
      setTimeout(() => get().clearPendingDamage(evt.id), PENDING_DAMAGE_TTL_MS);
    },

    clearPendingDamage: (id) =>
      set((s) => ({ pendingDamageEvents: s.pendingDamageEvents.filter((e) => e.id !== id) })),

    showShieldBlock: (playerId, evt) =>
      set((s) => ({ shieldBlocks: { ...s.shieldBlocks, [playerId]: evt } })),

    showDodge: (playerId, evt) =>
      set((s) => ({ dodges: { ...s.dodges, [playerId]: evt } })),

    showBossCrit: (evt) => set({ bossCrit: evt }),

    applyEffect: (key, effect) =>
      set((s) => {
        const rest = (s.activeEffects[key] ?? []).filter((e) => e.effectType !== effect.effectType);
        return {
          activeEffects: { ...s.activeEffects, [key]: [...rest, toEffectState(effect, Date.now())] },
        };
      }),

    expireEffect: (key, effectType) =>
      set((s) => {
        const list = s.activeEffects[key];
        if (!list) return {};
        const next = { ...s.activeEffects };
        const kept = list.filter((e) => e.effectType !== effectType);
        if (kept.length === 0) delete next[key];
        else next[key] = kept;
        return { activeEffects: next };
      }),

    hydrateEffects: (effects) => {
      const now = Date.now();
      const next: Record<string, ActiveEffectState[]> = {};
      for (const e of effects) {
        const key = e.targetKind === 'boss' ? BOSS_EFFECT_KEY : e.playerId;
        if (!key) continue;
        (next[key] ??= []).push(toEffectState(e, now));
      }
      set({ activeEffects: next });
    },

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

    setSessionSummaries: (summaries, throwTitle) =>
      set({ sessionSummaries: summaries, throwTitle: throwTitle ?? null }),
    setPendingGameMode: (mode) => set({ pendingGameMode: mode }),

    setLeavingLobby: (leaving) => set({ isLeavingLobby: leaving }),

    clearAll: () => {
      clearTimeout(specialWarningTimer);
      set({
        currentLobby: null,
        currentPlayer: null,
        currentBoss: null,
        attackAnimations: [],
        inviteLink: null,
        error: null,
        countdown: null,
        minions: new Map(),
        telegraph: null,
        specialWarning: null,
        debuffPopups: {},
        bossPhase: 1,
        bossPhaseMessage: null,
        bossEnraged: false,
        bossEnrageMessage: null,
        pendingDamageEvents: [],
        shieldBlocks: {},
        dodges: {},
        bossCrit: null,
        activeEffects: {},
        revivalSessions: {},
        battleRemountKey: 0,
        isBattleUnmounting: false,
        sessionSummaries: null,
        throwTitle: null,
        pendingGameMode: null,
        isLeavingLobby: false,
      });
    },
  }))
);
