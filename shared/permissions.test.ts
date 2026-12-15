import { describe, it, expect } from 'vitest';
import { canPerform, isCoHost, HOST_ONLY_ACTIONS, type HostAction } from './permissions';

const ALL: HostAction[] = [
  'transfer_host', 'manage_co_hosts', 'youtube',
  'manage_tickets', 'manage_teams', 'run_round', 'lobby_settings', 'end_game',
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
