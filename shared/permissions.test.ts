import { describe, it, expect } from 'vitest';
import {
  canPerform, canRemovePlayer, isCoHost, removalAllowedNow, HOST_ONLY_ACTIONS, type HostAction,
} from './permissions';
import type { GamePhase } from './gameEvents';

const ALL: HostAction[] = [
  'transfer_host', 'manage_co_hosts', 'youtube',
  'manage_tickets', 'manage_teams', 'run_round', 'lobby_settings', 'end_game',
  'remove_offline_player',
];
const lobby = { hostId: 'h', coHostIds: ['c'] };

describe('canPerform', () => {
  it.each(ALL)('host may %s', (a) => expect(canPerform(lobby, 'h', a)).toBe(true));
  it.each(ALL)('co-host on %s', (a) =>
    expect(canPerform(lobby, 'c', a)).toBe(!HOST_ONLY_ACTIONS.includes(a)));
  it.each(ALL)('other player may not %s', (a) => expect(canPerform(lobby, 'x', a)).toBe(false));
  it.each(ALL)('falsy ids and lobby deny %s', (a) => {
    expect(canPerform(lobby, undefined, a)).toBe(false);
    expect(canPerform(lobby, null, a)).toBe(false);
    expect(canPerform(lobby, '', a)).toBe(false);
    expect(canPerform(null, 'h', a)).toBe(false);
    expect(canPerform(undefined, 'h', a)).toBe(false);
  });
  it('lobby without coHostIds acts like an empty list', () => {
    expect(canPerform({ hostId: 'h' }, 'c', 'run_round')).toBe(false);
  });
  it('co-host cannot transfer host', () => {
    expect(canPerform(lobby, 'c', 'transfer_host')).toBe(false);
  });
  it('host-only set is exactly the three actions', () => {
    expect([...HOST_ONLY_ACTIONS]).toEqual(['transfer_host', 'manage_co_hosts', 'youtube']);
  });
});

describe('isCoHost', () => {
  it('true only for listed ids', () => {
    expect(isCoHost(lobby, 'c')).toBe(true);
    expect(isCoHost(lobby, 'h')).toBe(false);
    expect(isCoHost(lobby, 'x')).toBe(false);
    expect(isCoHost({}, 'c')).toBe(false);
    expect(isCoHost(null, 'c')).toBe(false);
    expect(isCoHost(lobby, null)).toBe(false);
  });
});

describe('canRemovePlayer (Phase 64 D-01, D-02)', () => {
  const roles = { hostId: 'h', coHostIds: ['c', 'c2'] };

  it.each([
    ['h', 'x', true], // host removes a player
    ['h', 'c', true], // host removes a co-host
    ['c', 'x', true], // co-host removes a player
    ['c', 'spectator', true], // co-host removes a spectator
    ['c', 'h', false], // never the host
    ['c', 'c2', false], // co-host against co-host
    ['h', 'h', false], // self
    ['c', 'c', false], // self
    ['x', 'x', false], // self
    ['x', 'y', false], // ordinary player
    ['x', 'h', false],
  ] as const)('%s removing %s is %s', (actor, target, allowed) => {
    expect(canRemovePlayer(roles, actor, target)).toBe(allowed);
  });

  it('denies an unknown actor and a missing lobby', () => {
    expect(canRemovePlayer(roles, undefined, 'x')).toBe(false);
    expect(canRemovePlayer(roles, null, 'x')).toBe(false);
    expect(canRemovePlayer(null, 'h', 'x')).toBe(false);
    expect(canRemovePlayer(undefined, 'h', 'x')).toBe(false);
  });
});

describe('removalAllowedNow (Phase 64 D-04)', () => {
  const phases: GamePhase[] = [
    'lobby', 'battle', 'scoring', 'reveal', 'discussion', 'next_level', 'victory', 'game_over',
  ];

  it.each(phases)('Simple allows %s', (gamePhase) => {
    expect(removalAllowedNow({ gameMode: 'simple', gamePhase })).toBe(true);
  });

  it.each(phases)('Battle and a lobby without gameMode on %s', (gamePhase) => {
    const allowed = gamePhase === 'lobby' || gamePhase === 'discussion';
    expect(removalAllowedNow({ gameMode: 'battle', gamePhase })).toBe(allowed);
    expect(removalAllowedNow({ gamePhase })).toBe(allowed);
  });

  it('denies a missing lobby', () => {
    expect(removalAllowedNow(null)).toBe(false);
    expect(removalAllowedNow(undefined)).toBe(false);
  });
});
