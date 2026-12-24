/**
 * Throws on screen at the Simple table (Phase 58). Timers live here, not in
 * animation callbacks, so every stage happens on time even when nothing is
 * painting. The server decides every outcome; this only times what it sent.
 */
import { create } from 'zustand';
import type { AvatarClass, ServerToClientEvents } from '@shared/gameEvents';
import { THROW_RULES, THROWABLE_NAMES, type ThrowableId } from '@shared/throwableTypes';
import { getQualityBudget } from '@/lib/settings/qualitySettings';
import { useAudio } from '@/lib/stores/useAudio';
import { useGameState } from '@/lib/stores/useGameState';
import { splatSpot } from './throwMotion';

/** Durations in ms (UI-SPEC Surfaces 3 to 5 and 11). */
export const THROW_TIMING = Object.freeze({
  flightMs: 650,
  blockFlightMs: 520,
  /** How long the class move itself lasts, within markMs. */
  blockMoveMs: 700,
  markMs: 900,
  missMs: 900,
  /** A miss that doesn't fly shows its mark this long. */
  missMarkMs: 1500,
  splatHoldMs: 3000,
  splatFadeMs: 1000,
  announceMs: 3000,
  /** How long the live region is empty before it repeats itself. */
  reannounceMs: 100,
} as const);

export interface ThrowEntry {
  throwId: string;
  kind: 'hit' | 'blocked' | 'missed';
  stage: 'flight' | 'result';
  fromId: string;
  targetId: string;
  throwableId: ThrowableId;
  blockerClass?: AvatarClass;
  fading: boolean;
  landedAt?: number;
  /** Index into SPLAT_SPOTS, fixed when the entry is created. Only hits use it. */
  spot: number;
}

type ThrownData = Parameters<ServerToClientEvents['simple:item_thrown']>[0];
type MissedData = Parameters<ServerToClientEvents['simple:throw_missed']>[0];

interface ThrowState {
  /** True while the Simple table is mounted; throws that arrive otherwise are dropped. */
  active: boolean;
  reducedMotion: boolean;
  /** Results are in the order they landed, so the newest splat is last. */
  entries: ThrowEntry[];
  coolingDown: boolean;
  flipLocked: boolean;
  /** The viewer's own latest outcome, for screen readers. */
  announcement: string;
  setActive: (on: boolean) => void;
  setReducedMotion: (on: boolean) => void;
  receiveThrown: (data: ThrownData) => void;
  receiveMissed: (data: MissedData) => void;
  startCooldown: () => void;
  lockForFlip: () => void;
  drop: (throwId: string) => void;
  /** Back to the unmounted state. reducedMotion stays: it mirrors a preference. */
  reset: () => void;
}

/** Pending timers, keyed by throwId (or a fixed '@' key for the flags). */
const timers = new Map<string, ReturnType<typeof setTimeout>[]>();

function after(key: string, ms: number, run: () => void): void {
  const pending = timers.get(key) ?? [];
  pending.push(setTimeout(run, ms));
  timers.set(key, pending);
}

function cancel(key: string): void {
  timers.get(key)?.forEach(clearTimeout);
  timers.delete(key);
}

/** The server sends no id for a miss. */
let missCount = 0;

const canReceive = (active: boolean) => active && !document.hidden;

export const useThrowStore = create<ThrowState>()((set, get) => {
  const patch = (throwId: string, change: Partial<ThrowEntry>) =>
    set((s) => ({
      entries: s.entries.map((e) => (e.throwId === throwId ? { ...e, ...change } : e)),
    }));

  const remove = (throwId: string) => {
    cancel(throwId);
    set((s) => ({ entries: s.entries.filter((e) => e.throwId !== throwId) }));
  };

  const flightIsFull = () =>
    get().entries.filter((e) => e.stage === 'flight').length >=
    getQualityBudget().maxThrowsInFlight;

  /** Oldest first out, on the target's avatar and then on the whole table. */
  const trimSplats = (targetId: string) => {
    const { maxSplats, maxSplatsPerAvatar } = getQualityBudget();
    const splats = () => get().entries.filter((e) => e.kind === 'hit' && e.stage === 'result');
    const onTarget = splats().filter((e) => e.targetId === targetId);
    onTarget.slice(0, Math.max(0, onTarget.length - maxSplatsPerAvatar)).forEach((e) => {
      remove(e.throwId);
    });
    const all = splats();
    all.slice(0, Math.max(0, all.length - maxSplats)).forEach((e) => remove(e.throwId));
  };

  /** A hit or block reaches its target. */
  const land = (throwId: string) => {
    const entry = get().entries.find((e) => e.throwId === throwId);
    if (!entry) return;
    if (entry.kind === 'blocked') {
      get()
        .entries.filter(
          (e) => e.kind === 'blocked' && e.stage === 'result' && e.targetId === entry.targetId,
        )
        .forEach((e) => remove(e.throwId));
    }
    const landed: ThrowEntry = { ...entry, stage: 'result', landedAt: Date.now() };
    set((s) => ({ entries: [...s.entries.filter((e) => e.throwId !== throwId), landed] }));

    if (entry.kind === 'blocked') {
      after(throwId, THROW_TIMING.markMs, () => remove(throwId));
      return;
    }
    if (!get().reducedMotion) {
      after(throwId, THROW_TIMING.splatHoldMs, () => patch(throwId, { fading: true }));
    }
    after(throwId, THROW_TIMING.splatHoldMs + THROW_TIMING.splatFadeMs, () => remove(throwId));
    trimSplats(entry.targetId);
    useAudio.getState().playSplat();
  };

  /**
   * Only the thrower's own throw is announced (UI-SPEC Surface 11). A screen
   * reader reads a live region only when its text changes, so a repeat of what
   * is showing is cleared first.
   */
  const announce = (kind: ThrowEntry['kind'], targetId: string, throwableId: ThrowableId) => {
    const name = useGameState.getState().currentLobby?.players?.find((p) => p.id === targetId)?.name;
    if (!name) return;
    const item = THROWABLE_NAMES[throwableId].toLowerCase();
    const announcement = {
      hit: `Your ${item} hit ${name}.`,
      blocked: `${name} blocked your ${item}.`,
      missed: `Your ${item} missed ${name}.`,
    }[kind];
    const repeated = get().announcement === announcement;
    cancel('@announce');
    set({ announcement: repeated ? '' : announcement });
    if (repeated) after('@announce', THROW_TIMING.reannounceMs, () => set({ announcement }));
    after('@announce', THROW_TIMING.announceMs, () => set({ announcement: '' }));
  };

  const raiseFlag = (flag: 'coolingDown' | 'flipLocked', ms: number) => {
    cancel(`@${flag}`);
    set({ [flag]: true });
    after(`@${flag}`, ms, () => set({ [flag]: false }));
  };

  return {
    active: false,
    reducedMotion: false,
    entries: [],
    coolingDown: false,
    flipLocked: false,
    announcement: '',

    setActive: (on) => (on ? set({ active: true }) : get().reset()),
    setReducedMotion: (on) => set({ reducedMotion: on }),

    receiveThrown: ({ throwId, fromId, targetId, throwableId, outcome, blockerClass }) => {
      const { active, entries, reducedMotion } = get();
      if (!canReceive(active) || entries.some((e) => e.throwId === throwId)) return;
      if (fromId === useGameState.getState().currentPlayer?.id) {
        announce(outcome, targetId, throwableId);
      }
      const taken = entries
        .filter((e) => e.kind === 'hit' && e.targetId === targetId)
        .map((e) => e.spot);
      const skipFlight = reducedMotion || flightIsFull();
      set({
        entries: [
          ...entries,
          {
            throwId,
            kind: outcome,
            stage: 'flight',
            fromId,
            targetId,
            throwableId,
            blockerClass,
            fading: false,
            spot: outcome === 'hit' ? splatSpot(throwId, taken) : 0,
          },
        ],
      });
      if (skipFlight) {
        land(throwId);
        return;
      }
      const flightMs = outcome === 'hit' ? THROW_TIMING.flightMs : THROW_TIMING.blockFlightMs;
      after(throwId, flightMs, () => land(throwId));
    },

    receiveMissed: ({ targetId, throwableId }) => {
      const { active, entries, reducedMotion } = get();
      if (!canReceive(active)) return;
      announce('missed', targetId, throwableId);
      const still = reducedMotion || flightIsFull();
      const throwId = `miss-${++missCount}`;
      set({
        entries: [
          ...entries,
          {
            throwId,
            kind: 'missed',
            stage: still ? 'result' : 'flight',
            fromId: useGameState.getState().currentPlayer?.id ?? '',
            targetId,
            throwableId,
            fading: false,
            landedAt: still ? Date.now() : undefined,
            spot: 0,
          },
        ],
      });
      after(throwId, still ? THROW_TIMING.missMarkMs : THROW_TIMING.missMs, () => remove(throwId));
    },

    startCooldown: () => raiseFlag('coolingDown', THROW_RULES.cooldownMs),
    lockForFlip: () => raiseFlag('flipLocked', THROW_RULES.flipLockMs),
    drop: remove,

    reset: () => {
      [...timers.keys()].forEach(cancel);
      set({
        active: false,
        entries: [],
        coolingDown: false,
        flipLocked: false,
        announcement: '',
      });
    },
  };
});
