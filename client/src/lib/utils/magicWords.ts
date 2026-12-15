/**
 * Magic words moved to shared/ so the server can parse emotes too (Phase 55.1 S4).
 * Client imports keep working through this re-export.
 */
export * from '@shared/magicWords';
export type { MagicEffectType } from '@shared/magicWords';
