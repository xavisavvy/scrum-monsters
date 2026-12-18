import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GAME_MODE_HINTS, GAME_MODE_LABELS, LOBBY_COPY } from './gameModeCopy';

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

  it('keeps the Battle lobby wording unchanged (WR-06)', () => {
    expect(LOBBY_COPY.battle).toEqual({
      teamsTitle: 'Battle Teams',
      ticketsTitle: 'Battle Objectives',
      hostAddTickets: 'Add tickets to begin the battle',
      waitingForHostStart: 'Waiting for host to start the battle...',
    });
  });

  it('uses session wording in Simple with no battle terms', () => {
    expect(LOBBY_COPY.simple).toEqual({
      teamsTitle: 'Teams',
      ticketsTitle: 'Tickets',
      hostAddTickets: 'Add tickets to start estimating',
      waitingForHostStart: 'Waiting for host to start estimating...',
    });
    expect(Object.values(LOBBY_COPY.simple).join(' ').toLowerCase()).not.toContain('battle');
  });

  it('Lobby routes the strings through the copy table', () => {
    const lobby = read('Lobby.tsx');
    expect(lobby).toContain('lobbyCopy.teamsTitle');
    expect(lobby).toContain('lobbyCopy.ticketsTitle');
    expect(lobby).toContain('lobbyCopy.hostAddTickets');
    expect(lobby).toContain('lobbyCopy.waitingForHostStart');
    expect(lobby).not.toContain('Battle Objectives');
    expect(lobby).not.toContain('begin the battle');
  });
});
