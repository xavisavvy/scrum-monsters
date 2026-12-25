import { describe, it, expect, vi, afterEach } from 'vitest';
import { gameLogger } from './logger';
import { getForcedBoss, resolveForcedBoss } from './devForceBoss';

const env = (NODE_ENV: string | undefined, DEV_FORCE_BOSS?: string) => ({ NODE_ENV, DEV_FORCE_BOSS });

describe('getForcedBoss', () => {
  it.each(['development', 'test'])('forces the named boss when NODE_ENV is %s', (nodeEnv) => {
    expect(getForcedBoss(env(nodeEnv, 'scope-creep-beast'))).toBe('scope-creep-beast');
  });

  it('is ignored in production', () => {
    expect(getForcedBoss(env('production', 'scope-creep-beast'))).toBeNull();
  });

  it('is ignored when NODE_ENV is unset', () => {
    expect(getForcedBoss({ DEV_FORCE_BOSS: 'scope-creep-beast' })).toBeNull();
  });

  it.each(['staging', 'Development', ''])('is ignored when NODE_ENV is "%s"', (nodeEnv) => {
    expect(getForcedBoss(env(nodeEnv, 'scope-creep-beast'))).toBeNull();
  });

  it.each(['nope', '__proto__', 'toString', 'Scope-Creep-Beast', '', undefined])(
    'is ignored for the value %s',
    (value) => {
      expect(getForcedBoss(env('development', value))).toBeNull();
    },
  );
});

describe('resolveForcedBoss logging', () => {
  afterEach(() => vi.restoreAllMocks());
  const spyLog = () => ({
    info: vi.spyOn(gameLogger, 'info').mockImplementation((() => undefined) as never),
    warn: vi.spyOn(gameLogger, 'warn').mockImplementation((() => undefined) as never),
  });

  it.each(['nope', '__proto__'])('warns once about the unknown value %s', (value) => {
    const { info, warn } = spyLog();
    expect(resolveForcedBoss(env('development', value))).toBeNull();
    expect(resolveForcedBoss(env('development', value))).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(info).not.toHaveBeenCalled();
  });

  it('says once, at info level, that a boss is forced', () => {
    const { info, warn } = spyLog();
    expect(resolveForcedBoss(env('development', 'bug-hydra'))).toBe('bug-hydra');
    expect(resolveForcedBoss(env('development', 'bug-hydra'))).toBe('bug-hydra');
    expect(info).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it('stays quiet when nothing is set or the environment refuses it', () => {
    const { info, warn } = spyLog();
    expect(resolveForcedBoss(env('development'))).toBeNull();
    expect(resolveForcedBoss(env('production', 'sprint-demon'))).toBeNull();
    expect(info).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});
