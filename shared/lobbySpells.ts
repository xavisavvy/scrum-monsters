/**
 * Lobby spell helpers shared by the server spell log and the client replay (Phase 55.1 S4).
 */
import { detectMagicWords, type MagicEffectType } from './magicWords';

/** Effects that only draw something: they change no buff state, so a rejoiner needs no replay. */
export const VISUAL_ONLY_EFFECTS: readonly MagicEffectType[] = [
  'fire', 'ice', 'heal', 'lightning', 'magic', 'love',
  'confetti', 'rage', 'sleep', 'sparkle',
];

/** Effects that end by themselves after a fixed time. */
export const TIMED_EFFECT_DURATIONS_MS: Readonly<Partial<Record<MagicEffectType, number>>> = {
  hold: 5000,
  chaos: 5000,
  massacre: 15000,
};

/** True when the message casts at least one buff-state effect (not visual-only, not dragon). */
export function isBuffRelevantEmote(message: string): boolean {
  return detectMagicWords(message).some(
    (effect) => effect !== 'dragon' && !VISUAL_ONLY_EFFECTS.includes(effect),
  );
}

export interface LobbySpellSnapshotEntry {
  playerId: string;
  message: string;
  ageMs: number;
}
