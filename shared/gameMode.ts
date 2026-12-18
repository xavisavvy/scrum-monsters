import type { ClientToServerEvents, Lobby } from './gameEvents';

/**
 * Game mode contract (Phase 56). A lobby is either a Battle lobby (boss fights,
 * the original game) or a Simple lobby (estimation rounds without combat).
 */
export const GAME_MODES = ['battle', 'simple'] as const;
export type GameMode = (typeof GAME_MODES)[number];

/** Battle is the default for fresh lobbies (SIMPLE-01 / D-11). */
export const DEFAULT_GAME_MODE: GameMode = 'battle';

/**
 * Read a lobby's mode. The only place the Battle fallback lives, so legacy
 * fakes and old in-memory lobbies without the field behave as Battle.
 */
export function getGameMode(
  lobby: Pick<Lobby, 'gameMode'> | { gameMode?: GameMode } | null | undefined,
): GameMode {
  return lobby?.gameMode ?? DEFAULT_GAME_MODE;
}

export function isSimpleMode(
  lobby: Pick<Lobby, 'gameMode'> | { gameMode?: GameMode } | null | undefined,
): boolean {
  return getGameMode(lobby) === 'simple';
}

/**
 * Client events that only make sense with combat. Blocked in Simple lobbies.
 * battle_emote is included because Simple rounds have no avatar positions
 * (D-04); Phase 57/58 may remove it. player_charge, toggle_ready, lobby_* and
 * youtube_* stay allowed.
 */
export const COMBAT_ONLY_EVENTS: ReadonlySet<keyof ClientToServerEvents> = new Set<
  keyof ClientToServerEvents
>([
  'attack_boss',
  'boss_damage_player',
  'player_projectile',
  'attack_player',
  'heal_party',
  'revive_start',
  'attack_minion',
  'use_ability',
  'use_item',
  'player_pos',
  'player_jump',
  'battle_emote',
]);

export function isCombatEventBlocked(
  event: string,
  lobby: Pick<Lobby, 'gameMode'> | { gameMode?: GameMode } | null | undefined,
): boolean {
  return COMBAT_ONLY_EVENTS.has(event as keyof ClientToServerEvents) && isSimpleMode(lobby);
}
