import { describe, it, expect, beforeEach } from 'vitest';
import { LobbySpellLog, LOBBY_SPELL_LOG_MAX } from './LobbySpellLog';
import { ScopedEventBus } from '../events';

describe('LobbySpellLog', () => {
  let bus: ScopedEventBus;
  let t: number;
  let log: LobbySpellLog;

  beforeEach(() => {
    bus = new ScopedEventBus();
    t = 1000;
    log = new LobbySpellLog({ eventBus: bus, now: () => t });
  });

  it('ignores non-buff messages and records buff messages', () => {
    expect(log.record('L', 'p1', 'fire!')).toBe(false);
    expect(log.record('L', 'p1', 'hello')).toBe(false);
    expect(log.record('L', 'p1', 'haste @bob')).toBe(true);
    expect(log.snapshot('L')).toHaveLength(1);
  });

  it('keeps at most 100 entries, dropping the oldest', () => {
    for (let i = 0; i < LOBBY_SPELL_LOG_MAX + 5; i++) log.record('L', `p${i}`, 'haste');
    const snap = log.snapshot('L');
    expect(snap).toHaveLength(LOBBY_SPELL_LOG_MAX);
    expect(snap[0].playerId).toBe('p5');
  });

  it('returns oldest first with ageMs relative to now', () => {
    log.record('L', 'p1', 'haste');
    t = 1500;
    log.record('L', 'p2', 'slow');
    t = 2000;
    expect(log.snapshot('L')).toEqual([
      { playerId: 'p1', message: 'haste', ageMs: 1000 },
      { playerId: 'p2', message: 'slow', ageMs: 500 },
    ]);
  });

  it('clears on a phase change away from lobby, only for that lobby', () => {
    log.record('A', 'p1', 'haste');
    log.record('B', 'p1', 'haste');
    bus.emit('session:phase_changed', { lobbyId: 'A', oldPhase: 'lobby', newPhase: 'battle' });
    expect(log.snapshot('A')).toEqual([]);
    expect(log.snapshot('B')).toHaveLength(1);
  });

  it('keeps the log when the new phase is lobby', () => {
    log.record('A', 'p1', 'haste');
    bus.emit('session:phase_changed', { lobbyId: 'A', oldPhase: 'victory', newPhase: 'lobby' });
    expect(log.snapshot('A')).toHaveLength(1);
  });

  it('clears on lobby destroy and drops a departed player entries', () => {
    log.record('A', 'p1', 'haste');
    log.record('A', 'p2', 'haste');
    bus.emit('session:player_left', { lobbyId: 'A', playerId: 'p1' });
    expect(log.snapshot('A').map((e) => e.playerId)).toEqual(['p2']);
    bus.emit('session:lobby_destroyed', { lobbyId: 'A' } as any);
    expect(log.snapshot('A')).toEqual([]);
  });
});
