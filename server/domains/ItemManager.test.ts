/**
 * ItemManager Tests
 *
 * TDD suite for server-authoritative item inventory and validation.
 * Tests inventory management, item use validation, effect emission, and cleanup.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ITEM_ORDER, type ItemType } from '../../shared/itemTypes';
import { ITEM_REFUSALS } from '../../shared/itemCopy';
import { ItemManager, ItemManagerDeps } from './ItemManager';
import { AbilityManager } from './AbilityManager';
import { BOSS_BEHAVIORS, type BossType } from './boss-ai';
import { ScopedEventBus } from '../events';
import { createBossHarness, type BossHarness } from '../test/bossHarness';
import { AvatarClass } from '../../shared/gameEvents';

// Mock combat state for testing
interface MockPlayerCombat {
  playerId: string;
  hp: number;
  maxHp: number;
  combatState: 'fighting' | 'downed' | 'ghost';
}

interface MockBossCombat {
  bossId: string;
  hp: number;
  maxHp: number;
}

interface MockCombatState {
  lobbyId: string;
  boss?: MockBossCombat;
  players: Map<string, MockPlayerCombat>;
}

describe('ItemManager - Inventory Management', () => {
  let itemManager: ItemManager;
  let eventBus: ScopedEventBus;
  let mockCombatState: MockCombatState;
  let deps: ItemManagerDeps;

  beforeEach(() => {
    eventBus = new ScopedEventBus();

    mockCombatState = {
      lobbyId: 'lobby-1',
      boss: { bossId: 'boss-1', hp: 1000, maxHp: 1000 },
      players: new Map([
        ['player-1', { playerId: 'player-1', hp: 100, maxHp: 100, combatState: 'fighting' }],
      ]),
    };

    deps = {
      eventBus,
      combatManager: {
        getCombatState: vi.fn(() => mockCombatState as any),
      },
      getPlayerClass: vi.fn(() => 'warrior' as AvatarClass),
    };

    itemManager = new ItemManager(deps);
  });

  it('should add item to empty inventory', () => {
    const result = itemManager.awardItem('lobby-1', 'player-1', 'heal_potion');

    expect(result.awarded).toBe(true);
    expect(result.itemType).toBe('heal_potion');

    const inventory = itemManager.getInventory('lobby-1', 'player-1');
    expect(inventory.get('heal_potion')).toBe(1);
  });

  it('should increment existing item count', () => {
    itemManager.awardItem('lobby-1', 'player-1', 'heal_potion');
    itemManager.awardItem('lobby-1', 'player-1', 'heal_potion');

    const inventory = itemManager.getInventory('lobby-1', 'player-1');
    expect(inventory.get('heal_potion')).toBe(2);
  });

  it('should respect MAX_ITEMS_PER_TYPE', () => {
    // Award 5 items (max)
    for (let i = 0; i < 5; i++) {
      const result = itemManager.awardItem('lobby-1', 'player-1', 'heal_potion');
      expect(result.awarded).toBe(true);
    }

    // 6th item should fail
    const result = itemManager.awardItem('lobby-1', 'player-1', 'heal_potion');
    expect(result.awarded).toBe(false);

    const inventory = itemManager.getInventory('lobby-1', 'player-1');
    expect(inventory.get('heal_potion')).toBe(5);
  });

  it('should select random item type when none specified', () => {
    const result = itemManager.awardItem('lobby-1', 'player-1');

    expect(result.awarded).toBe(true);
    expect(ITEM_ORDER).toContain(result.itemType);

    const inventory = itemManager.getInventory('lobby-1', 'player-1');
    expect(inventory.get(result.itemType)).toBe(1);
  });

  it('should return empty map for unknown player', () => {
    const inventory = itemManager.getInventory('lobby-1', 'unknown-player');

    expect(inventory).toBeInstanceOf(Map);
    expect(inventory.size).toBe(0);
  });
});

describe('ItemManager - Item Use Validation', () => {
  let itemManager: ItemManager;
  let eventBus: ScopedEventBus;
  let mockCombatState: MockCombatState;
  let deps: ItemManagerDeps;

  beforeEach(() => {
    eventBus = new ScopedEventBus();

    mockCombatState = {
      lobbyId: 'lobby-1',
      boss: { bossId: 'boss-1', hp: 1000, maxHp: 1000 },
      // Hurt, so a Heal Potion has something to do (D-14).
      players: new Map([
        ['player-1', { playerId: 'player-1', hp: 50, maxHp: 100, combatState: 'fighting' }],
      ]),
    };

    deps = {
      eventBus,
      combatManager: {
        getCombatState: vi.fn(() => mockCombatState as any),
      },
      getPlayerClass: vi.fn(() => 'warrior' as AvatarClass),
    };

    itemManager = new ItemManager(deps);
  });

  it('should succeed when player has item and is fighting', () => {
    itemManager.awardItem('lobby-1', 'player-1', 'heal_potion');

    const result = itemManager.useItem('lobby-1', 'player-1', 'heal_potion');

    expect(result.success).toBe(true);
    expect(result.error).toBeUndefined();
  });

  it('should fail when item not in inventory', () => {
    const result = itemManager.useItem('lobby-1', 'player-1', 'heal_potion');

    expect(result.success).toBe(false);
    expect(result.error).toBe(ITEM_REFUSALS.noneHeld);
  });

  it('should fail when combat not active', () => {
    itemManager.awardItem('lobby-1', 'player-1', 'heal_potion');
    deps.combatManager.getCombatState = vi.fn(() => undefined);

    const result = itemManager.useItem('lobby-1', 'player-1', 'heal_potion');

    expect(result.success).toBe(false);
    expect(result.error).toBe(ITEM_REFUSALS.notInBattle);
  });

  it('should fail when player not fighting (downed)', () => {
    itemManager.awardItem('lobby-1', 'player-1', 'heal_potion');
    mockCombatState.players.get('player-1')!.combatState = 'downed';

    const result = itemManager.useItem('lobby-1', 'player-1', 'heal_potion');

    expect(result.success).toBe(false);
    expect(result.error).toBe(ITEM_REFUSALS.downed);
  });

  it('should decrement count and remove at 0', () => {
    itemManager.awardItem('lobby-1', 'player-1', 'heal_potion');
    itemManager.awardItem('lobby-1', 'player-1', 'heal_potion');

    // Use first item
    itemManager.useItem('lobby-1', 'player-1', 'heal_potion');
    let inventory = itemManager.getInventory('lobby-1', 'player-1');
    expect(inventory.get('heal_potion')).toBe(1);

    // Use second item
    itemManager.useItem('lobby-1', 'player-1', 'heal_potion');
    inventory = itemManager.getInventory('lobby-1', 'player-1');
    expect(inventory.get('heal_potion')).toBeUndefined();
  });
});

describe('ItemManager - Effect Application', () => {
  let itemManager: ItemManager;
  let eventBus: ScopedEventBus;
  let mockCombatState: MockCombatState;
  let deps: ItemManagerDeps;
  let emitSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    eventBus = new ScopedEventBus();
    emitSpy = vi.spyOn(eventBus, 'emit');

    mockCombatState = {
      lobbyId: 'lobby-1',
      boss: { bossId: 'boss-1', hp: 1000, maxHp: 1000 },
      // Hurt, so a Heal Potion has something to do (D-14).
      players: new Map([
        ['player-1', { playerId: 'player-1', hp: 50, maxHp: 100, combatState: 'fighting' }],
      ]),
    };

    deps = {
      eventBus,
      combatManager: {
        getCombatState: vi.fn(() => mockCombatState as any),
      },
      getPlayerClass: vi.fn(() => 'warrior' as AvatarClass),
    };

    itemManager = new ItemManager(deps);
  });

  it('should emit item:used event', () => {
    itemManager.awardItem('lobby-1', 'player-1', 'heal_potion');
    itemManager.useItem('lobby-1', 'player-1', 'heal_potion');

    expect(emitSpy).toHaveBeenCalledWith('item:used', expect.objectContaining({
      lobbyId: 'lobby-1',
      playerId: 'player-1',
      itemType: 'heal_potion',
      remainingCount: 0,
    }));
  });

  it('should emit item:effect_applied for heal_potion with correct payload', () => {
    itemManager.awardItem('lobby-1', 'player-1', 'heal_potion');
    itemManager.useItem('lobby-1', 'player-1', 'heal_potion');

    expect(emitSpy).toHaveBeenCalledWith('item:effect_applied', expect.objectContaining({
      lobbyId: 'lobby-1',
      playerId: 'player-1',
      itemType: 'heal_potion',
      effectType: 'heal',
      value: 30,
      durationMs: null,
      targetIds: ['player-1'],
    }));
  });

  it('should emit item:effect_applied for damage_boost with durationMs', () => {
    itemManager.awardItem('lobby-1', 'player-1', 'damage_boost');
    itemManager.useItem('lobby-1', 'player-1', 'damage_boost');

    expect(emitSpy).toHaveBeenCalledWith('item:effect_applied', expect.objectContaining({
      lobbyId: 'lobby-1',
      playerId: 'player-1',
      itemType: 'damage_boost',
      effectType: 'buff',
      value: 1.5,
      durationMs: 10000,
      targetIds: ['player-1'],
    }));
  });
});

describe('ItemManager - Cleanup', () => {
  let itemManager: ItemManager;
  let eventBus: ScopedEventBus;
  let mockCombatState: MockCombatState;
  let deps: ItemManagerDeps;

  beforeEach(() => {
    eventBus = new ScopedEventBus();

    mockCombatState = {
      lobbyId: 'lobby-1',
      boss: { bossId: 'boss-1', hp: 1000, maxHp: 1000 },
      players: new Map([
        ['player-1', { playerId: 'player-1', hp: 100, maxHp: 100, combatState: 'fighting' }],
      ]),
    };

    deps = {
      eventBus,
      combatManager: {
        getCombatState: vi.fn(() => mockCombatState as any),
      },
      getPlayerClass: vi.fn(() => 'warrior' as AvatarClass),
    };

    itemManager = new ItemManager(deps);
  });

  it('should remove all inventories for lobby', () => {
    itemManager.awardItem('lobby-1', 'player-1', 'heal_potion');
    itemManager.awardItem('lobby-1', 'player-2', 'damage_boost');

    itemManager.cleanupLobby('lobby-1');

    const inventory1 = itemManager.getInventory('lobby-1', 'player-1');
    const inventory2 = itemManager.getInventory('lobby-1', 'player-2');
    expect(inventory1.size).toBe(0);
    expect(inventory2.size).toBe(0);
  });

  it('should not affect other lobbies', () => {
    itemManager.awardItem('lobby-1', 'player-1', 'heal_potion');
    itemManager.awardItem('lobby-2', 'player-2', 'damage_boost');

    itemManager.cleanupLobby('lobby-1');

    const inventory1 = itemManager.getInventory('lobby-1', 'player-1');
    const inventory2 = itemManager.getInventory('lobby-2', 'player-2');
    expect(inventory1.size).toBe(0);
    expect(inventory2.get('damage_boost')).toBe(1);
  });

  it('should clear player inventories within lobby', () => {
    itemManager.awardItem('lobby-1', 'player-1', 'heal_potion');
    itemManager.awardItem('lobby-1', 'player-2', 'shield');

    itemManager.resetInventories('lobby-1');

    const inventory1 = itemManager.getInventory('lobby-1', 'player-1');
    const inventory2 = itemManager.getInventory('lobby-1', 'player-2');
    expect(inventory1.size).toBe(0);
    expect(inventory2.size).toBe(0);
  });
});

/**
 * Phase 60 D-14: check, take, apply. Real CombatManager, EffectStore and AbilityManager.
 */
describe('ItemManager - check, take, apply', () => {
  let h: BossHarness | undefined;

  afterEach(() => {
    h?.stop();
    h = undefined;
  });

  const USER = 'p0';
  const ALLY = 'p1';
  const OTHER_ALLY = 'p2';

  function fight(bossType: BossType = 'bug-hydra', autoVote = false) {
    const f = (h = createBossHarness({
      bossType,
      classes: ['artificer', 'cleric', 'rogue'],
      spectators: 1,
      autoVote,
    }));
    const abilities = new AbilityManager({
      eventBus: f.bus,
      combatManager: {
        getCombatState: (l) => f.combat.getCombatState(l),
        canUseClassAbility: () => true,
      },
      getPlayerClass: () => 'artificer',
    });
    const deps: ItemManagerDeps = {
      eventBus: f.bus,
      combatManager: f.combat,
      getPlayerClass: () => 'artificer',
      abilities: {
        hasActiveCooldown: (l, p) => abilities.getActiveCooldowns(l, p).length > 0,
        finishCooldowns: (l, p) => abilities.finishCooldowns(l, p),
      },
      effects: f.effects,
    };
    const items = new ItemManager(deps);
    return {
      f,
      items,
      deps,
      abilities,
      give: (type: ItemType, playerId = USER) => items.awardItem(f.lobbyId, playerId, type),
      use: (type: ItemType, playerId = USER) => items.useItem(f.lobbyId, playerId, type),
      count: (type: ItemType, playerId = USER) =>
        items.getInventory(f.lobbyId, playerId).get(type) ?? 0,
      drain: () => f.effects.addPlayerDebuff(f.lobbyId, USER, 'drained', 30, 10_000),
      silence: () => f.effects.addPlayerDebuff(f.lobbyId, USER, 'silenced', 1, 10_000),
      down: (playerId: string) => f.combat.downPlayer(f.lobbyId, playerId),
    };
  }

  type Fight = ReturnType<typeof fight>;

  const refusals: Array<{
    row: string;
    item: ItemType;
    sentence: string;
    held?: number;
    arrange: (t: Fight) => void;
  }> = [
    { row: 'downed', item: 'damage_boost', sentence: ITEM_REFUSALS.downed, arrange: (t) => t.down(USER) },
    {
      row: 'out',
      item: 'damage_boost',
      sentence: ITEM_REFUSALS.downed,
      arrange: (t) => {
        t.down(USER);
        t.f.advance(30_000);
      },
    },
    {
      row: 'no battle',
      item: 'damage_boost',
      sentence: ITEM_REFUSALS.notInBattle,
      arrange: (t) => t.f.combat.cleanupLobby(t.f.lobbyId),
    },
    { row: 'none held', item: 'shield', sentence: ITEM_REFUSALS.noneHeld, held: 0, arrange: () => {} },
    { row: 'full HP', item: 'heal_potion', sentence: ITEM_REFUSALS.hpFull, arrange: () => {} },
    {
      row: 'phased out',
      item: 'bomb',
      sentence: ITEM_REFUSALS.bossPhasedOut,
      arrange: (t) => {
        t.deps.combatManager.isPhasedOut = () => true;
      },
    },
    { row: 'dead boss', item: 'bomb', sentence: ITEM_REFUSALS.bossDefeated, arrange: (t) => t.f.setBossHp(0) },
    { row: 'boost, dead boss', item: 'damage_boost', sentence: ITEM_REFUSALS.boostBossDefeated, arrange: (t) => t.f.setBossHp(0) },
    { row: 'shield, dead boss', item: 'shield', sentence: ITEM_REFUSALS.shieldBossDefeated, arrange: (t) => t.f.setBossHp(0) },
    {
      row: 'moved to Spectators',
      item: 'bomb',
      sentence: ITEM_REFUSALS.notInBattle,
      arrange: (t) => {
        t.deps.getParty = () => [{ id: ALLY, isConnected: true }];
      },
    },
    { row: 'nobody down', item: 'revive_token', sentence: ITEM_REFUSALS.nobodyDown, arrange: () => {} },
    {
      row: 'none revivable',
      item: 'revive_token',
      sentence: ITEM_REFUSALS.noneRevivable,
      arrange: (t) => {
        t.down(ALLY);
        t.f.advance(30_000);
      },
    },
    { row: 'no cooldown', item: 'cold_brew', sentence: ITEM_REFUSALS.noCooldown, arrange: () => {} },
    { row: 'no debuff', item: 'cleanse', sentence: ITEM_REFUSALS.nothingToCleanse, arrange: () => {} },
  ];

  it.each(refusals)('refuses and keeps the item: $row', ({ item, sentence, held = 2, arrange }) => {
    const t = fight();
    for (let i = 0; i < held; i++) t.give(item);
    arrange(t);

    expect(t.use(item)).toEqual({ success: false, error: sentence });

    expect(t.count(item)).toBe(held);
    expect(t.f.events('item:used')).toEqual([]);
    expect(t.f.events('item:effect_applied')).toEqual([]);
  });

  it('asking twice says the same and changes nothing', () => {
    const t = fight();
    t.give('revive_token');
    const emit = vi.spyOn(t.f.bus, 'emit');

    const first = t.use('revive_token');
    const second = t.use('revive_token');

    expect(second).toEqual(first);
    expect(emit).not.toHaveBeenCalled();
    expect(t.count('revive_token')).toBe(1);
  });

  it('says you are down before that you hold none', () => {
    const t = fight();
    t.down(USER);
    expect(t.use('bomb').error).toBe(ITEM_REFUSALS.downed);
  });

  it('says there is no battle before that you hold none', () => {
    const t = fight();
    t.f.combat.cleanupLobby(t.f.lobbyId);
    expect(t.use('bomb').error).toBe(ITEM_REFUSALS.notInBattle);
  });

  it('says you hold none before the reason of the item', () => {
    const t = fight();
    expect(t.use('cleanse').error).toBe(ITEM_REFUSALS.noneHeld);
  });

  it('lets a different item work right after a refusal', () => {
    const t = fight();
    t.give('heal_potion');
    t.give('shield');

    expect(t.use('heal_potion').success).toBe(false);
    expect(t.use('shield')).toEqual({ success: true });
  });

  it('two calls in a row with one item held: only the first works', () => {
    const t = fight();
    t.give('damage_boost');

    expect(t.use('damage_boost')).toEqual({ success: true });
    expect(t.use('damage_boost')).toEqual({ success: false, error: ITEM_REFUSALS.noneHeld });
    expect(t.f.events('item:used')).toHaveLength(1);
  });

  it('heals below full HP', () => {
    const t = fight();
    t.give('heal_potion');
    t.f.player(USER)!.hp = 10;

    expect(t.use('heal_potion')).toEqual({ success: true });
    expect(t.f.player(USER)!.hp).toBe(40);
  });

  it.each(['damage_boost', 'shield'] as const)('%s works again while already active', (item) => {
    const t = fight();
    t.give(item);
    t.give(item);

    expect(t.use(item)).toEqual({ success: true });
    expect(t.use(item)).toEqual({ success: true });
    expect(t.count(item)).toBe(0);
  });

  it('Bomb hits for 100 and reports the damage', () => {
    const t = fight();
    t.give('bomb');
    t.give('bomb');
    const hp = t.f.boss().hp;

    expect(t.use('bomb')).toEqual({ success: true });

    expect(t.f.boss().hp).toBe(hp - 100);
    expect(t.count('bomb')).toBe(1);
    expect(t.f.events('item:effect_applied')).toMatchObject([
      { itemType: 'bomb', effectType: 'damage', value: 100, targetIds: [USER] },
    ]);
  });

  it('Bomb on an exposed boss reports 125', () => {
    const t = fight();
    t.give('bomb');
    expect(t.f.cast(USER, 'artificer_weak_point').success).toBe(true);
    const hp = t.f.boss().hp;

    t.use('bomb');

    expect(t.f.boss().hp).toBe(hp - 125);
    expect(t.f.events('item:effect_applied')[0].value).toBe(125);
  });

  it('Bomb is refused and kept through a real Heisenbug phase-out, then works', () => {
    expect(BOSS_BEHAVIORS.heisenbug.phaseOut).toBeDefined();
    const t = fight('heisenbug', true);
    const step = () => {
      for (const id of [USER, ALLY, OTHER_ALLY]) {
        const player = t.f.player(id)!;
        player.hp = player.maxHp;
      }
      t.f.advance(100);
    };
    t.give('bomb');
    for (let i = 0; i < 600 && !t.f.combat.isPhasedOut(t.f.lobbyId); i++) step();
    expect(t.f.combat.isPhasedOut(t.f.lobbyId)).toBe(true);
    const hp = t.f.boss().hp;

    expect(t.use('bomb')).toEqual({ success: false, error: ITEM_REFUSALS.bossPhasedOut });
    expect(t.count('bomb')).toBe(1);
    expect(t.f.boss().hp).toBe(hp);
    expect(t.f.events('combat:attack_missed')).toEqual([]);

    for (let i = 0; i < 600 && t.f.combat.isPhasedOut(t.f.lobbyId); i++) step();
    expect(t.use('bomb')).toEqual({ success: true });
    expect(t.count('bomb')).toBe(0);
  });

  it('Revive Token brings back one ally and names only them', () => {
    const t = fight();
    t.give('revive_token');
    t.down(OTHER_ALLY);
    t.f.advance(1000);
    t.down(ALLY);

    expect(t.use('revive_token')).toEqual({ success: true });

    expect(t.f.player(OTHER_ALLY)!.combatState).toBe('fighting');
    expect(t.f.player(ALLY)!.combatState).toBe('downed');
    expect(t.f.events('item:effect_applied')).toMatchObject([
      { itemType: 'revive_token', effectType: 'revive', targetIds: [OTHER_ALLY] },
    ]);
    expect(t.count('revive_token')).toBe(0);
  });

  it('Cold Brew ends both cooldowns', () => {
    const t = fight();
    t.give('cold_brew');
    t.abilities.useAbility(t.f.lobbyId, USER, 'artificer_weak_point');
    t.abilities.useAbility(t.f.lobbyId, USER, 'artificer_supply_drop');
    expect(t.abilities.getActiveCooldowns(t.f.lobbyId, USER)).toHaveLength(2);

    expect(t.use('cold_brew')).toEqual({ success: true });

    expect(t.abilities.getActiveCooldowns(t.f.lobbyId, USER)).toEqual([]);
    expect(t.f.events('item:effect_applied')).toMatchObject([
      { itemType: 'cold_brew', effectType: 'cooldown_reset', targetIds: [USER] },
    ]);
  });

  it.each([
    { name: 'silence', silenced: true, drained: false, removed: ['silenced'] },
    { name: 'Drained', silenced: false, drained: true, removed: ['drained'] },
    { name: 'both', silenced: true, drained: true, removed: ['silenced', 'drained'] },
  ])('Cleanse lists what it removed: $name', ({ silenced, drained, removed }) => {
    const t = fight();
    t.give('cleanse');
    if (silenced) t.silence();
    if (drained) t.drain();
    t.f.effects.addPlayerDebuff(t.f.lobbyId, ALLY, 'silenced', 1, 10_000);

    expect(t.use('cleanse')).toEqual({ success: true });

    const [applied] = t.f.events('item:effect_applied');
    expect([...applied.removed!].sort()).toEqual([...removed].sort());
    expect(applied.targetIds).toEqual([USER]);
    expect(t.f.effects.isSilenced(t.f.lobbyId, USER)).toBe(false);
    expect(t.f.effects.getDrainPercent(t.f.lobbyId, USER)).toBe(0);
    expect(t.f.effects.isSilenced(t.f.lobbyId, ALLY)).toBe(true);
  });

  it.each(['bomb', 'revive_token', 'cold_brew', 'cleanse'] as const)(
    'keeps %s when what it needs is not wired',
    (item) => {
      const t = fight();
      const items = new ItemManager({
        eventBus: t.f.bus,
        combatManager: { getCombatState: (l) => t.f.combat.getCombatState(l) },
        getPlayerClass: () => 'artificer',
      });
      items.awardItem(t.f.lobbyId, USER, item);

      expect(items.useItem(t.f.lobbyId, USER, item).success).toBe(false);
      expect(items.getInventory(t.f.lobbyId, USER).get(item)).toBe(1);
      expect(t.f.events('item:used')).toEqual([]);
    },
  );

  it('refuses a spectator and a player who is not in the fight', () => {
    const t = fight();
    for (const id of ['s0', 'late-joiner']) {
      t.give('damage_boost', id);
      expect(t.use('damage_boost', id)).toEqual({ success: false, error: ITEM_REFUSALS.notInBattle });
      expect(t.count('damage_boost', id)).toBe(1);
    }
  });

  it('topUp raises counts to the numbers given, up to the stack limit', () => {
    const t = fight();
    t.give('bomb');
    t.give('shield');
    t.give('shield');

    t.items.topUp(t.f.lobbyId, USER, { bomb: 3, shield: 1, cleanse: 99 });

    expect(t.count('bomb')).toBe(3);
    expect(t.count('shield')).toBe(2);
    expect(t.count('cleanse')).toBe(5);
    expect(t.count('heal_potion')).toBe(0);
  });
});
