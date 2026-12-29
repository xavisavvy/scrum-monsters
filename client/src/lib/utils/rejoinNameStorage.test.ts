import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearRejoinName, nameForJoin, rememberRejoinName } from './rejoinNameStorage';

const KEY = 'scrum-monsters-rejoin-name';

describe('rejoinNameStorage', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it.each([
    ['ABC123', 'Sam', 'Sam (2)'],
    ['abc123', 'Sam', 'Sam (2)'],
    ['ABC123', 'Sam (2)', 'Sam (2)'],
    ['XYZ789', 'Sam', 'Sam'],
    ['ABC123', 'Tom', 'Tom'],
    ['ABC123', '', ''],
  ])('for lobby %s and the typed name "%s" gives "%s"', (lobbyId, typed, expected) => {
    rememberRejoinName('ABC123', 'Sam (2)');
    expect(nameForJoin(lobbyId, typed)).toBe(expected);
  });

  it('gives the typed name when nothing is remembered or it was cleared', () => {
    expect(nameForJoin('ABC123', 'Sam')).toBe('Sam');
    rememberRejoinName('ABC123', 'Sam (2)');
    clearRejoinName();
    expect(nameForJoin('ABC123', 'Sam')).toBe('Sam');
  });

  it.each(['{', 'null', '7', '{"lobbyId":1,"name":2}', '{"lobbyId":"ABC123"}'])(
    'ignores broken content %s',
    (raw) => {
      localStorage.setItem(KEY, raw);
      expect(nameForJoin('ABC123', 'Sam')).toBe('Sam');
    },
  );

  it('survives a storage that throws', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => rememberRejoinName('ABC123', 'Sam (2)')).not.toThrow();
    expect(() => clearRejoinName()).not.toThrow();
    expect(nameForJoin('ABC123', 'Sam')).toBe('Sam');
  });
});
