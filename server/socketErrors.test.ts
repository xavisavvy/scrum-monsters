import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';

const warn = vi.hoisted(() => vi.fn());
vi.mock('./logger.js', () => ({
  socketLogger: { warn, info: vi.fn(), debug: vi.fn(), error: vi.fn() },
  gameLogger: { warn: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn() },
}));

import { emitGameError, configureGameErrorContext } from './socketErrors.js';
import { gameErrorTotal } from './metrics.js';

async function count(reason: string): Promise<number> {
  const m = await gameErrorTotal.get();
  return m.values.find((v) => v.labels.reason === reason)?.value ?? 0;
}

function mockSocket() {
  return { id: 's1', data: { playerId: 'p1', lobbyId: 'L1' }, emit: vi.fn() };
}

describe('emitGameError', () => {
  beforeEach(() => {
    warn.mockClear();
    configureGameErrorContext({ getLobbyPhase: () => 'battle' });
  });

  it('emits unchanged string payload once and logs one warn', async () => {
    const s = mockSocket();
    const before = await count('not_found');
    emitGameError(s, 'Lobby not found', { event: 'join_lobby', reason: 'not_found' });
    expect(s.emit).toHaveBeenCalledTimes(1);
    expect(s.emit).toHaveBeenCalledWith('game_error', { message: 'Lobby not found' });
    expect(warn).toHaveBeenCalledTimes(1);
    const [obj, msg] = warn.mock.calls[0];
    expect(msg).toBe('game_error sent to client');
    expect(obj).toMatchObject({
      event: 'join_lobby',
      reason: 'not_found',
      lobbyId: 'L1',
      playerId: 'p1',
      socketId: 's1',
      gamePhase: 'battle',
      message: 'Lobby not found',
    });
    expect(await count('not_found')).toBe(before + 1);
  });

  it('passes object payloads through and logs code', () => {
    const s = mockSocket();
    const payload = { message: 'tie', code: 'TIE', tiedValues: [3, 5] as (number | '?')[] };
    emitGameError(s, payload, { event: 'x', reason: 'rejected' });
    expect(s.emit).toHaveBeenCalledWith('game_error', payload);
    expect(warn.mock.calls[0][0].code).toBe('TIE');
  });

  it('survives a throwing or missing resolver and never logs payload keys', () => {
    configureGameErrorContext({
      getLobbyPhase: () => {
        throw new Error('boom');
      },
    });
    const s = mockSocket();
    expect(() => emitGameError(s, 'x', { event: 'e', reason: 'internal' })).not.toThrow();
    const obj = warn.mock.calls[0][0];
    expect(obj.gamePhase).toBeUndefined();
    for (const k of ['payload', 'data', 'body']) expect(k in obj).toBe(false);
  });
});

describe('repository guard', () => {
  it('has no raw emit of game_error outside the helper', () => {
    const root = __dirname;
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          if (e.name === 'node_modules') continue;
          walk(full);
        } else if (e.name.endsWith('.ts') && !e.name.endsWith('.test.ts')) {
          if (e.name === 'socketErrors.ts' || e.name === 'socketHandlers.ts') continue;
          fs.readFileSync(full, 'utf8')
            .split('\n')
            .forEach((line, i) => {
              if (/\.emit\(\s*['"]game_error['"]/.test(line)) offenders.push(`${full}:${i + 1}`);
            });
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});
