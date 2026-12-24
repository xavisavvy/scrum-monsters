import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// The store reads localStorage when the module loads, so each case imports a
// fresh copy after arranging storage.
async function fresh() {
  vi.resetModules();
  return import('./throwPrefs');
}

describe('throwPrefs', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('defaults to allowing throws with the hint not dismissed', async () => {
    const { useThrowPrefs } = await fresh();
    expect(useThrowPrefs.getState().allowThrows).toBe(true);
    expect(useThrowPrefs.getState().hintDismissed).toBe(false);
  });

  it.each([
    ['broken JSON', '{nope'],
    ['null', 'null'],
    ['a number', '7'],
    ['wrong types', JSON.stringify({ allowThrows: 'false', hintDismissed: 1 })],
    ['an empty object', '{}'],
  ])('gives the defaults for %s', async (_label, stored) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { THROW_PREFS_KEY, loadThrowPrefs } = await fresh();
    localStorage.setItem(THROW_PREFS_KEY, stored);
    expect(loadThrowPrefs()).toEqual({ allowThrows: true, hintDismissed: false });
  });

  it('validates each field on its own', async () => {
    const { THROW_PREFS_KEY, loadThrowPrefs } = await fresh();
    localStorage.setItem(THROW_PREFS_KEY, JSON.stringify({ allowThrows: false, hintDismissed: 'yes' }));
    expect(loadThrowPrefs()).toEqual({ allowThrows: false, hintDismissed: false });
  });

  it('saves both setters, and a fresh load returns them', async () => {
    const first = await fresh();
    first.useThrowPrefs.getState().setAllowThrows(false);
    first.useThrowPrefs.getState().dismissHint();
    expect(JSON.parse(localStorage.getItem(first.THROW_PREFS_KEY)!)).toEqual({
      allowThrows: false,
      hintDismissed: true,
    });

    const second = await fresh();
    expect(second.useThrowPrefs.getState().allowThrows).toBe(false);
    expect(second.useThrowPrefs.getState().hintDismissed).toBe(true);
  });

  it("keeps another tab's opt-out when this tab dismisses the hint", async () => {
    const tabB = await fresh();
    const tabA = await fresh();
    tabA.useThrowPrefs.getState().setAllowThrows(false);
    tabB.useThrowPrefs.getState().dismissHint();
    expect(tabB.loadThrowPrefs()).toEqual({ allowThrows: false, hintDismissed: true });
  });

  it('does not throw when localStorage fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const { useThrowPrefs } = await fresh();
    expect(useThrowPrefs.getState().allowThrows).toBe(true);
    expect(() => useThrowPrefs.getState().setAllowThrows(false)).not.toThrow();
    expect(() => useThrowPrefs.getState().dismissHint()).not.toThrow();
    expect(useThrowPrefs.getState().allowThrows).toBe(false);
  });
});
