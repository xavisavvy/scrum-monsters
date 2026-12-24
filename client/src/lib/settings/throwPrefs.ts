import { create } from 'zustand';

/**
 * This browser's throwing preferences (Phase 58). `allowThrows` is the personal
 * opt-out (D-20). It reaches the server only through `set_throw_preference`,
 * never on the lobby or a player, so nobody else learns it (D-21).
 * `hintDismissed` remembers that the one-time hint is done with (D-04).
 */
export const THROW_PREFS_KEY = 'scrum-monsters-throw-prefs';

export interface ThrowPrefs {
  allowThrows: boolean;
  hintDismissed: boolean;
}

export function loadThrowPrefs(): ThrowPrefs {
  const defaults: ThrowPrefs = { allowThrows: true, hintDismissed: false };
  try {
    const stored = localStorage.getItem(THROW_PREFS_KEY);
    if (!stored) return defaults;
    const parsed = JSON.parse(stored) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object') return defaults;
    return {
      allowThrows: typeof parsed.allowThrows === 'boolean' ? parsed.allowThrows : defaults.allowThrows,
      hintDismissed:
        typeof parsed.hintDismissed === 'boolean' ? parsed.hintDismissed : defaults.hintDismissed,
    };
  } catch (error) {
    console.warn('Failed to load throw preferences:', error);
    return defaults;
  }
}

function saveThrowPrefs({ allowThrows, hintDismissed }: ThrowPrefs): void {
  try {
    localStorage.setItem(THROW_PREFS_KEY, JSON.stringify({ allowThrows, hintDismissed }));
  } catch (error) {
    console.warn('Failed to save throw preferences:', error);
  }
}

export interface ThrowPrefsState extends ThrowPrefs {
  setAllowThrows(value: boolean): void;
  dismissHint(): void;
}

export const useThrowPrefs = create<ThrowPrefsState>((set, get) => ({
  ...loadThrowPrefs(),

  setAllowThrows: (allowThrows) => {
    set({ allowThrows });
    saveThrowPrefs(get());
  },

  dismissHint: () => {
    set({ hintDismissed: true });
    saveThrowPrefs(get());
  },
}));
