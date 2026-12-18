import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GAME_MODE_HINTS, GAME_MODE_LABELS } from './gameModeCopy';

const dir = __dirname;
const read = (f: string) => readFileSync(resolve(dir, f), 'utf8');

describe('gameModeCopy leaf module (WR-01)', () => {
  it('exposes copy for every mode', () => {
    expect(GAME_MODE_LABELS.battle).toBe('⚔️ Battle');
    expect(GAME_MODE_LABELS.simple).toBe('🃏 Simple');
    expect(GAME_MODE_HINTS.simple).toBe('No boss: just estimate together.');
  });

  it('imports no component modules', () => {
    expect(read('gameModeCopy.ts')).not.toMatch(/from '\.{1,2}\//);
  });

  it('GameModeToggle does not import GameModeBadge (no cycle)', () => {
    expect(read('GameModeToggle.tsx')).not.toContain('GameModeBadge');
  });
});
