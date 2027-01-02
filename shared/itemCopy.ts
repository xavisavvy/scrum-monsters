/**
 * Why an item was not used (Phase 60 D-14), read by both server and client.
 * A leaf module with no component imports.
 *
 * Don't reword these: the text is from 60-UI-SPEC.md. shared/itemCopy.test.ts
 * holds a literal copy of each sentence.
 */

export const ITEM_REFUSALS = {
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
  /** Supply Drop, when nobody in the party can take an item. */
  bagsFull: "Everyone's bags are full. Supply Drop not used.",
} as const;

/** `game_error` code for a refused item, so one place shows it. */
export const ITEM_REFUSED_CODE = 'item_refused';

/** The first sentence: why, without what was not used. */
export function refusalReason(sentence: string): string {
  const end = sentence.indexOf('.');
  return end === -1 ? sentence : sentence.slice(0, end + 1);
}
