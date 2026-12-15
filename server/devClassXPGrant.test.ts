import { describe, it, expect, vi, beforeEach } from 'vitest';
import { socketLogger } from './logger';
import { isDevGrantAllowed, handleDevGrantClassXP } from './devClassXPGrant';
import { makeMockSocket } from './test/makeMockSocket';

function setup(nodeEnv: string | undefined, grantResult: unknown = { avatarClass: 'warrior', granted: 5000, newTotal: 5000 }) {
  const { socket, emitted } = makeMockSocket();
  const grantClassXPToTier = vi.fn().mockReturnValue(grantResult);
  const run = (tier: 'Expert' | 'Master' = 'Master') =>
    handleDevGrantClassXP(socket as any, { tier }, {
      classMasteryManager: { grantClassXPToTier } as any,
      nodeEnv,
    });
  return { socket, emitted, grantClassXPToTier, run };
}

describe('isDevGrantAllowed', () => {
  it('allows only development and test', () => {
    expect(isDevGrantAllowed('development')).toBe(true);
    expect(isDevGrantAllowed('test')).toBe(true);
  });
  it('fails closed for production, unset, empty and unknown values', () => {
    expect(isDevGrantAllowed('production')).toBe(false);
    expect(isDevGrantAllowed(undefined)).toBe(false);
    expect(isDevGrantAllowed('')).toBe(false);
    expect(isDevGrantAllowed('staging')).toBe(false);
  });
});

describe('handleDevGrantClassXP', () => {
  const warnSpy = vi.spyOn(socketLogger, 'warn').mockImplementation((() => undefined) as never);
  beforeEach(() => warnSpy.mockClear());
  const reasons = () =>
    warnSpy.mock.calls
      .map((c) => c[0] as { reason?: string })
      .filter((o) => o && typeof o === 'object' && 'reason' in o)
      .map((o) => o.reason);

  it('logs reasons dev_disabled, not_in_lobby and rejected', () => {
    const a = setup('production');
    a.run();
    const b = setup('development');
    b.run();
    const c = setup('development', null);
    c.socket.data.playerId = 'p1';
    c.socket.data.lobbyId = 'l1';
    c.run();
    expect(reasons()).toEqual(['dev_disabled', 'not_in_lobby', 'rejected']);
  });

  it.each(['production', undefined, 'staging'])('refuses when nodeEnv is %s', (env) => {
    const { socket, emitted, grantClassXPToTier, run } = setup(env);
    socket.data.playerId = 'p1';
    socket.data.lobbyId = 'l1';
    run();
    expect(grantClassXPToTier).not.toHaveBeenCalled();
    expect(emitted).toEqual([
      { event: 'game_error', data: { message: 'Dev tools are disabled on this server.' } },
    ]);
  });

  it('grants in development using socket identity only', () => {
    const { socket, emitted, grantClassXPToTier, run } = setup('development');
    socket.data.playerId = 'p1';
    socket.data.lobbyId = 'l1';
    run('Expert');
    expect(grantClassXPToTier).toHaveBeenCalledTimes(1);
    expect(grantClassXPToTier).toHaveBeenCalledWith('l1', 'p1', 'Expert');
    expect(emitted).toEqual([]);
  });

  it('asks the player to join a lobby when identity is missing', () => {
    const { emitted, grantClassXPToTier, run } = setup('development');
    run();
    expect(grantClassXPToTier).not.toHaveBeenCalled();
    expect(emitted).toEqual([{ event: 'game_error', data: { message: 'Join a lobby first.' } }]);
  });

  it('asks the player to pick a class when the manager returns null', () => {
    const { socket, emitted, run } = setup('development', null);
    socket.data.playerId = 'p1';
    socket.data.lobbyId = 'l1';
    run();
    expect(emitted).toEqual([{ event: 'game_error', data: { message: 'Pick a class first.' } }]);
  });
});
