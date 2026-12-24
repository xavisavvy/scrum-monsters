import { create } from 'zustand';

export type QualityChoice = 'auto' | 'low' | 'medium' | 'high';
export type QualityLevel = 'low' | 'medium' | 'high';
export type AnimationsMode = 'full' | 'reduced';

export interface QualityBudget {
  maxHz: 30 | 60;
  maxProjectiles: number;
  particleScale: number;
  dropShadow: boolean;
  /** Live floating damage/heal numbers kept per avatar. */
  maxDamageNumbers: number;
  /** Thrown items flying at once on the Simple table; further ones skip the flight. */
  maxThrowsInFlight: number;
  /** Splats kept on the whole table. */
  maxSplats: number;
  /** Splats kept on one avatar. */
  maxSplatsPerAvatar: number;
}

export const QUALITY_BUDGETS: Record<QualityLevel, QualityBudget> = {
  low: { maxHz: 30, maxProjectiles: 10, particleScale: 0.4, dropShadow: false, maxDamageNumbers: 2, maxThrowsInFlight: 2, maxSplats: 4, maxSplatsPerAvatar: 1 },
  medium: { maxHz: 60, maxProjectiles: 25, particleScale: 0.7, dropShadow: false, maxDamageNumbers: 4, maxThrowsInFlight: 8, maxSplats: 12, maxSplatsPerAvatar: 2 },
  high: { maxHz: 60, maxProjectiles: 60, particleScale: 1, dropShadow: true, maxDamageNumbers: 8, maxThrowsInFlight: 12, maxSplats: 12, maxSplatsPerAvatar: 2 },
};

export const QUALITY_SETTINGS_KEY = 'scrum-monsters-quality-settings';

const CHOICES: readonly QualityChoice[] = ['auto', 'low', 'medium', 'high'];
const ANIMATION_MODES: readonly AnimationsMode[] = ['full', 'reduced'];

export function loadQualitySettings(): {
  choice: QualityChoice;
  animationsOverride: AnimationsMode | null;
} {
  const defaults = { choice: 'auto' as QualityChoice, animationsOverride: null as AnimationsMode | null };
  try {
    const stored = localStorage.getItem(QUALITY_SETTINGS_KEY);
    if (!stored) return defaults;
    const parsed = JSON.parse(stored) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object') return defaults;
    const choice = CHOICES.includes(parsed.choice as QualityChoice)
      ? (parsed.choice as QualityChoice)
      : defaults.choice;
    const animationsOverride = ANIMATION_MODES.includes(parsed.animationsOverride as AnimationsMode)
      ? (parsed.animationsOverride as AnimationsMode)
      : null;
    return { choice, animationsOverride };
  } catch (error) {
    console.warn('Failed to load quality settings:', error);
    return defaults;
  }
}

function saveQualitySettings(choice: QualityChoice, animationsOverride: AnimationsMode | null): void {
  try {
    localStorage.setItem(QUALITY_SETTINGS_KEY, JSON.stringify({ choice, animationsOverride }));
  } catch (error) {
    console.warn('Failed to save quality settings:', error);
  }
}

export interface QualityState {
  choice: QualityChoice;
  autoLevel: QualityLevel;
  effectiveLevel: QualityLevel;
  animationsOverride: AnimationsMode | null;
  animations: AnimationsMode;
  autoGuessApplied: boolean;
  settingsOpen: boolean;
  setChoice(choice: QualityChoice): void;
  setAnimations(mode: AnimationsMode): void;
  applyAutoGuess(level: QualityLevel): void;
  stepDownAuto(): QualityLevel | null;
  forceLowReduced(): void;
  setSettingsOpen(open: boolean): void;
}

interface Core {
  choice: QualityChoice;
  autoLevel: QualityLevel;
  animationsOverride: AnimationsMode | null;
}

function derive(core: Core): Pick<QualityState, 'effectiveLevel' | 'animations'> {
  const effectiveLevel = core.choice === 'auto' ? core.autoLevel : core.choice;
  const animations = core.animationsOverride ?? (effectiveLevel === 'low' ? 'reduced' : 'full');
  return { effectiveLevel, animations };
}

const initial = loadQualitySettings();
const initialCore: Core = { ...initial, autoLevel: 'high' };

export const useQuality = create<QualityState>((set, get) => ({
  ...initialCore,
  ...derive(initialCore),
  autoGuessApplied: false,
  settingsOpen: false,

  setChoice: (choice) => {
    const core = { ...pick(get()), choice };
    set({ choice, ...derive(core) });
    saveQualitySettings(choice, core.animationsOverride);
  },

  setAnimations: (mode) => {
    const core = { ...pick(get()), animationsOverride: mode };
    set({ animationsOverride: mode, ...derive(core) });
    saveQualitySettings(core.choice, mode);
  },

  applyAutoGuess: (level) => {
    const core = { ...pick(get()), autoLevel: level };
    set({ autoLevel: level, autoGuessApplied: true, ...derive(core) });
  },

  stepDownAuto: () => {
    const state = get();
    if (state.choice !== 'auto') return null;
    const next: QualityLevel | null =
      state.autoLevel === 'high' ? 'medium' : state.autoLevel === 'medium' ? 'low' : null;
    if (!next) return null;
    const core = { ...pick(state), autoLevel: next };
    set({ autoLevel: next, ...derive(core) });
    return next;
  },

  forceLowReduced: () => {
    const core: Core = { choice: 'low', autoLevel: get().autoLevel, animationsOverride: 'reduced' };
    set({ choice: 'low', animationsOverride: 'reduced', ...derive(core) });
    saveQualitySettings('low', 'reduced');
  },

  setSettingsOpen: (open) => set({ settingsOpen: open }),
}));

function pick(s: QualityState): Core {
  return { choice: s.choice, autoLevel: s.autoLevel, animationsOverride: s.animationsOverride };
}

/** Reads the current budget; for rAF loops that must not subscribe to React. */
export function getQualityBudget(): QualityBudget {
  return QUALITY_BUDGETS[useQuality.getState().effectiveLevel];
}
