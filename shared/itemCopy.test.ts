import { describe, it, expect } from 'vitest';
import { ITEM_REFUSALS, ITEM_REFUSED_CODE, refusalReason } from './itemCopy';

describe('item refusal text (D-14)', () => {
  it('stores the UI-SPEC sentences word for word', () => {
    expect(ITEM_REFUSALS).toEqual({
      downed: "You're down. Items can't be used.",
      notInBattle: 'Items only work during a battle.',
      noneHeld: "You don't have that item.",
      hpFull: 'Your HP is full. Heal Potion not used.',
      bossPhasedOut: 'The boss is phased out. Bomb not used.',
      bossDefeated: 'The boss is already down. Bomb not used.',
      boostBossDefeated: 'The boss is already down. Damage Boost not used.',
      shieldBossDefeated: 'The boss is already down. Shield Charm not used.',
      nobodyDown: 'Nobody is down. Revive Token not used.',
      noneRevivable: 'No downed ally can be revived again. Revive Token not used.',
      noCooldown: 'No ability is cooling down. Cold Brew not used.',
      nothingToCleanse: "You aren't silenced or drained. Cleanse not used.",
      bagsFull: "Everyone's bags are full. Supply Drop not used.",
    });
    expect(ITEM_REFUSED_CODE).toBe('item_refused');
  });

  it.each(Object.entries(ITEM_REFUSALS))('%s has no em dash or exclamation mark', (_key, text) => {
    expect(text).not.toMatch(/[\u2013\u2014!]/);
  });

  it('gives the first sentence as the reason', () => {
    expect(refusalReason(ITEM_REFUSALS.nobodyDown)).toBe('Nobody is down.');
    expect(refusalReason(ITEM_REFUSALS.downed)).toBe("You're down.");
    expect(refusalReason(ITEM_REFUSALS.notInBattle)).toBe('Items only work during a battle.');
  });
});
