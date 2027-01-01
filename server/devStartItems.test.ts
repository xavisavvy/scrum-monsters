import { describe, it, expect, vi, afterEach } from 'vitest';
import { gameLogger } from './logger';
import { getStartItems, resolveStartItems } from './devStartItems';

const env = (NODE_ENV: string | undefined, DEV_START_ITEMS?: string) => ({ NODE_ENV, DEV_START_ITEMS });

describe('getStartItems', () => {
  it.each(['development', 'test'])('parses the counts when NODE_ENV is %s', (nodeEnv) => {
    expect(getStartItems(env(nodeEnv, 'bomb:3,cleanse:1'))).toEqual({ bomb: 3, cleanse: 1 });
  });

  it.each(['production', 'staging', 'Development', '', undefined])(
    'is ignored when NODE_ENV is %s',
    (nodeEnv) => {
      expect(getStartItems(env(nodeEnv, 'bomb:3'))).toBeNull();
    },
  );

  it.each([
    'nope:1', '__proto__:1', 'toString:1', 'constructor:1',
    'bomb:0', 'bomb:6', 'bomb:-1', 'bomb:1.5', 'bomb:', 'bomb', 'bomb:2:3',
    '', undefined,
  ])('gives nothing for the value %s', (value) => {
    expect(getStartItems(env('development', value))).toBeNull();
  });

  it('keeps the good entries beside the bad ones, ignoring spaces', () => {
    expect(getStartItems(env('development', ' bomb:5 , toString:2, shield:9 ,heal_potion:1'))).toEqual({
      bomb: 5,
      heal_potion: 1,
    });
  });
});

describe('resolveStartItems logging', () => {
  afterEach(() => vi.restoreAllMocks());
  const spyLog = () => ({
    info: vi.spyOn(gameLogger, 'info').mockImplementation((() => undefined) as never),
    warn: vi.spyOn(gameLogger, 'warn').mockImplementation((() => undefined) as never),
  });

  it('warns once, naming every entry it left out', () => {
    const { info, warn } = spyLog();
    const value = env('development', 'bomb:1,__proto__:1,shield:9');

    expect(resolveStartItems(value)).toEqual({ bomb: 1 });
    resolveStartItems(value);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toEqual({ ignored: ['__proto__:1', 'shield:9'] });
    expect(info).toHaveBeenCalledTimes(1);
  });

  it('says nothing when the variable is not allowed here', () => {
    const { info, warn } = spyLog();
    resolveStartItems(env('production', 'nope:1,bomb:1'));
    expect(info).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});
