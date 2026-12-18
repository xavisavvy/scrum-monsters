import { describe, it, expect } from 'vitest';
import {
  COMBAT_ONLY_EVENTS,
  DEFAULT_GAME_MODE,
  GAME_MODES,
  getGameMode,
  isCombatEventBlocked,
  isSimpleMode,
} from './gameMode';

describe('gameMode helpers', () => {
  it('defaults to battle', () => {
    expect(DEFAULT_GAME_MODE).toBe('battle');
    expect([...GAME_MODES]).toEqual(['battle', 'simple']);
  });

  it('getGameMode falls back to battle', () => {
    expect(getGameMode(undefined)).toBe('battle');
    expect(getGameMode(null)).toBe('battle');
    expect(getGameMode({})).toBe('battle');
    expect(getGameMode({ gameMode: 'simple' })).toBe('simple');
  });

  it('isSimpleMode', () => {
    expect(isSimpleMode(null)).toBe(false);
    expect(isSimpleMode({ gameMode: 'battle' })).toBe(false);
    expect(isSimpleMode({ gameMode: 'simple' })).toBe(true);
  });

  it('COMBAT_ONLY_EVENTS has exactly the combat events', () => {
    expect([...COMBAT_ONLY_EVENTS].sort()).toEqual(
      [
        'attack_boss', 'boss_damage_player', 'player_projectile', 'attack_player',
        'heal_party', 'revive_start', 'attack_minion', 'use_ability', 'use_item',
        'player_pos', 'player_jump', 'battle_emote',
      ].sort(),
    );
    for (const e of ['toggle_ready', 'player_charge', 'lobby_emote', 'submit_score', 'start_battle']) {
      expect(COMBAT_ONLY_EVENTS.has(e as never)).toBe(false);
    }
  });

  it('isCombatEventBlocked only blocks combat events in simple lobbies', () => {
    expect(isCombatEventBlocked('attack_boss', { gameMode: 'simple' })).toBe(true);
    expect(isCombatEventBlocked('attack_boss', { gameMode: 'battle' })).toBe(false);
    expect(isCombatEventBlocked('attack_boss', undefined)).toBe(false);
    expect(isCombatEventBlocked('submit_score', { gameMode: 'simple' })).toBe(false);
  });
});
