// One saved master volume for all game audio (D-12). Old isMuted flag
// migrates to volume 0 (revised D-13: one mute for all music and sound).

export const DEFAULT_MASTER_VOLUME = 0.75;
export const MASTER_VOLUME_STORAGE_KEY = 'scrum-monsters-mute-settings';

export interface SavedAudioSettings {
  masterVolume: number;
}

export function clampVolume(v: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return DEFAULT_MASTER_VOLUME;
  return Math.min(1, Math.max(0, v));
}

/** Scale a base volume by the master volume; result is always within 0..1. */
export function scaled(base: number, master: number): number {
  return clampVolume(base * clampVolume(master));
}

/** YouTube's setVolume takes an integer 0..100. */
export function toYoutubeVolume(master: number): number {
  return Math.round(clampVolume(master) * 100);
}

function getStorage(): typeof localStorage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function loadAudioSettings(storage: typeof localStorage | undefined = getStorage()): SavedAudioSettings {
  try {
    const raw = storage?.getItem(MASTER_VOLUME_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const p = parsed as { masterVolume?: unknown; isMuted?: unknown };
        if (typeof p.masterVolume === 'number' && Number.isFinite(p.masterVolume)) {
          return { masterVolume: clampVolume(p.masterVolume) };
        }
        // Migration: old mute flag with no saved volume -> volume 0.
        if (p.isMuted === true) return { masterVolume: 0 };
      }
    }
  } catch {
    // malformed JSON or blocked storage: fall through to defaults
  }
  return { masterVolume: DEFAULT_MASTER_VOLUME };
}

export function saveAudioSettings(
  s: SavedAudioSettings,
  storage: typeof localStorage | undefined = getStorage(),
): void {
  try {
    storage?.setItem(
      MASTER_VOLUME_STORAGE_KEY,
      JSON.stringify({ masterVolume: clampVolume(s.masterVolume) }),
    );
  } catch {
    // Safari private mode / quota: non-critical
  }
}
