/**
 * Supply Drop (Phase 60 D-03, D-04): who receives, what rolls, and when it is refused.
 */
import { describe, it, expect, vi } from 'vitest';
import { ItemManager } from './ItemManager';
import type { LobbyCombatState } from './CombatManager';
import { ScopedEventBus, type DomainEventMap } from '../events';
import { ITEM_REFUSALS } from '../../shared/itemCopy';
import {
  ITEM_DEFINITIONS,
  ITEM_ORDER,
  MAX_ITEMS_PER_TYPE,
  type ItemType,
} from '../../shared/itemTypes';
import { mulberry32 } from '../sim/rng';

const LOBBY = 'lobby-1';
const CASTER = 'caster';

interface Member {
  id: string;
  /** Left out of the fight when 'joined', as a player who arrived mid-ticket is. */
  state?: 'fighting' | 'downed' | 'ghost' | 'joined';
  isConnected?: boolean;
}

/** A party in lobby order, with the caster first. */
function setup(allies: Member[], rng: () => number = mulberry32(7)) {
  const members: Member[] = [{ id: CASTER }, ...allies];
  const players = new Map(
    members
      .filter((m) => m.state !== 'joined')
      .map((m) => [m.id, { playerId: m.id, combatState: m.state ?? 'fighting' }]),
  );
  const eventBus = new ScopedEventBus();
  const roll = vi.fn(rng);
  const items = new ItemManager({
    eventBus,
    combatManager: { getCombatState: () => ({ players }) as unknown as LobbyCombatState },
    getPlayerClass: () => 'artificer',
    getParty: () => members.map((m) => ({ id: m.id, isConnected: m.isConnected ?? true })),
    rng: roll,
  });

  const awards: DomainEventMap['item:awarded'][] = [];
  eventBus.on('item:awarded', (payload) => {
    awards.push(payload);
  });

  return {
    items,
    rng: roll,
    /** Gives a player items before the drop; forgotten by `awards`. */
    hold(playerId: string, type: ItemType, count: number) {
      for (let i = 0; i < count; i++) items.awardItem(LOBBY, playerId, type);
      awards.length = 0;
    },
    fill(playerId: string, types: readonly ItemType[] = ITEM_ORDER) {
      for (const type of types) this.hold(playerId, type, MAX_ITEMS_PER_TYPE);
    },
    drop: () => items.supplyDrop(LOBBY, CASTER, 3),
    refusal: () => items.supplyRefusal(LOBBY, CASTER),
    awards,
    /** How many each player got from the drop. */
    given(): Record<string, number> {
      const result: Record<string, number> = {};
      for (const { playerId } of awards) result[playerId] = (result[playerId] ?? 0) + 1;
      return result;
    },
  };
}

describe('Supply Drop: who receives (D-04)', () => {
  it('gives the caster one and one each to the two allies holding the fewest', () => {
    const t = setup([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]);
    t.hold('a', 'bomb', 3);
    t.hold('b', 'bomb', 1);
    t.hold('c', 'bomb', 2);
    t.hold('c', 'shield', 2);

    t.drop();

    // d holds none, b holds one
    expect(t.given()).toEqual({ [CASTER]: 1, d: 1, b: 1 });
  });

  it('breaks a tie by lobby order', () => {
    const t = setup([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]);

    t.drop();

    expect(t.given()).toEqual({ [CASTER]: 1, a: 1, b: 1 });
  });

  it('puts fighting allies before downed ones, even when they hold more', () => {
    const t = setup([
      { id: 'downed', state: 'downed' },
      { id: 'a' },
      { id: 'b' },
      { id: 'c' },
    ]);
    t.hold('a', 'bomb', 4);
    t.hold('b', 'bomb', 4);
    t.hold('c', 'bomb', 5);

    t.drop();

    expect(t.given()).toEqual({ [CASTER]: 1, a: 1, b: 1 });
  });

  it('puts allies who are out or joined mid-ticket last', () => {
    const t = setup([
      { id: 'out', state: 'ghost' },
      { id: 'late', state: 'joined' },
      { id: 'downed', state: 'downed' },
      { id: 'a' },
    ]);
    t.hold('a', 'bomb', 4);
    t.hold('downed', 'bomb', 2);

    t.drop();

    expect(t.given()).toEqual({ [CASTER]: 1, a: 1, downed: 1 });
  });

  it('still gives to an ally who is out when nobody else is left', () => {
    const t = setup([{ id: 'out', state: 'ghost' }, { id: 'late', state: 'joined' }]);

    t.drop();

    expect(t.given()).toEqual({ [CASTER]: 1, out: 1, late: 1 });
  });

  it('never gives to a disconnected ally, or to anyone outside the party', () => {
    const t = setup([{ id: 'away', isConnected: false }, { id: 'a' }, { id: 'b' }]);
    t.hold('a', 'bomb', 3);

    t.drop();

    expect(t.given()).toEqual({ [CASTER]: 1, a: 1, b: 1 });
  });
});

describe('Supply Drop: full stacks and small teams', () => {
  it('rolls another type for an ally at the limit of the rolled one', () => {
    const t = setup([{ id: 'a' }], () => 0);
    t.hold('a', 'heal_potion', MAX_ITEMS_PER_TYPE);

    t.drop();

    expect(t.awards.filter((a) => a.playerId === 'a').map((a) => a.itemType)).toEqual([
      'damage_boost',
    ]);
    expect(t.awards).toHaveLength(3);
  });

  it('rolls another type for the caster once a stack fills up', () => {
    const t = setup([], () => 0);
    t.hold(CASTER, 'heal_potion', MAX_ITEMS_PER_TYPE - 1);

    t.drop();

    expect(t.awards.map((a) => a.itemType)).toEqual(['heal_potion', 'damage_boost', 'damage_boost']);
  });

  it('skips an ally full of all seven for the next one', () => {
    const t = setup([{ id: 'full' }, { id: 'a' }, { id: 'b', state: 'downed' }]);
    t.fill('full');

    t.drop();

    expect(t.given()).toEqual({ [CASTER]: 1, a: 1, b: 1 });
  });

  it('with one ally gives the caster two and the ally one', () => {
    const t = setup([{ id: 'a' }]);
    t.drop();
    expect(t.given()).toEqual({ [CASTER]: 2, a: 1 });
    expect(t.awards).toHaveLength(3);
  });

  it('with no ally gives the caster three', () => {
    const t = setup([]);
    t.drop();
    expect(t.given()).toEqual({ [CASTER]: 3 });
  });

  it('with a full caster gives two allies one each and loses the rest', () => {
    const t = setup([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    t.fill(CASTER);

    t.drop();

    expect(t.given()).toEqual({ a: 1, b: 1 });
  });

  it('with a full caster and one ally gives that ally one', () => {
    const t = setup([{ id: 'a' }]);
    t.fill(CASTER);

    t.drop();

    expect(t.given()).toEqual({ a: 1 });
  });

  it('says every award came from the caster, their own included', () => {
    const t = setup([{ id: 'a' }, { id: 'b' }]);

    t.drop();

    expect(t.awards).toHaveLength(3);
    expect(t.awards.map((a) => a.fromPlayerId)).toEqual([CASTER, CASTER, CASTER]);
  });
});

describe('Supply Drop: refusal', () => {
  it('is refused when nobody has room', () => {
    const t = setup([{ id: 'a' }, { id: 'away', isConnected: false }]);
    t.fill(CASTER);
    t.fill('a');

    expect(t.refusal()).toBe(ITEM_REFUSALS.bagsFull);
    t.drop();
    expect(t.awards).toEqual([]);
  });

  it.each([
    { who: 'the caster', full: ['a'] },
    { who: 'an ally', full: [CASTER] },
    { who: 'everyone', full: [] },
  ])('is allowed when $who has room, and rolls nothing to find out', ({ full }) => {
    const t = setup([{ id: 'a' }]);
    for (const id of full) t.fill(id);

    expect(t.refusal()).toBeNull();
    expect(t.rng).not.toHaveBeenCalled();
    expect(t.awards).toEqual([]);
  });

  it('counts one free slot of one type as room', () => {
    const t = setup([]);
    t.fill(CASTER, ITEM_ORDER.slice(0, -1));
    t.hold(CASTER, 'cleanse', MAX_ITEMS_PER_TYPE - 1);

    expect(t.refusal()).toBeNull();
    t.drop();
    expect(t.awards.map((a) => a.itemType)).toEqual(['cleanse']);
  });
});

describe('Supply Drop: the rolls (D-03)', () => {
  it('follows the drop weights over 12,000 seeded rolls', () => {
    const eventBus = new ScopedEventBus();
    const items = new ItemManager({
      eventBus,
      combatManager: { getCombatState: () => undefined },
      getPlayerClass: () => 'artificer',
      rng: mulberry32(12),
    });
    const counts = new Map<ItemType, number>();
    let rolls = 0;
    eventBus.on('item:awarded', ({ itemType }) => {
      counts.set(itemType, (counts.get(itemType) ?? 0) + 1);
      rolls++;
    });

    // A fresh lobby each time, so no stack is ever full.
    for (let i = 0; i < 4000; i++) items.supplyDrop(`lobby-${i}`, CASTER, 3);

    expect(rolls).toBe(12_000);
    const total = ITEM_ORDER.reduce((sum, type) => sum + ITEM_DEFINITIONS[type].dropWeight, 0);
    for (const type of ITEM_ORDER) {
      const share = ITEM_DEFINITIONS[type].dropWeight / total;
      expect(Math.abs((counts.get(type) ?? 0) / rolls - share)).toBeLessThan(0.02);
    }
  });

  it('a ticket drop uses the same rolls and is still lost on a full stack', () => {
    const t = setup([], () => 0);
    t.hold(CASTER, 'heal_potion', MAX_ITEMS_PER_TYPE);

    expect(t.items.awardItem(LOBBY, CASTER)).toEqual({ awarded: false, itemType: 'heal_potion' });
    expect(t.awards).toEqual([]);
  });
});
