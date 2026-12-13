/**
 * Phase 54 effect consumers, end to end through the production singletons
 * (server/domains/index.ts wiring): crit, dodge, shields, attack slow, cooldown reduction.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import {
  eventBus,
  combatManager,
  abilityManager,
  effectStore,
  sessionManager,
  classMasteryManager,
} from './index';
import type { TeamType } from '../../shared/gameEvents';

const LOBBY = 'test-effect-consumers-lobby';
const P = 'effect-player';

type Sessions = { lobbies: Map<string, unknown> };
const sessionLobbies = () => (sessionManager as unknown as Sessions).lobbies;

function setupFightingPlayer(playerId = P, hp = 100) {
  combatManager.initializeCombat(LOBBY, [{ id: playerId, team: 'developers' as TeamType }], 0);
  const ps = combatManager.getCombatState(LOBBY)!.players.get(playerId)!;
  ps.hp = hp;
  ps.maxHp = hp;
  ps.combatState = 'fighting';
}

function applyEffect(over: Record<string, unknown>) {
  eventBus.emit('ability:effect_applied', {
    lobbyId: LOBBY,
    playerId: P,
    abilityId: 'test_ability',
    effectType: 'buff',
    targetIds: [P],
    value: 0,
    ...over,
  } as never);
}

function emitsOf(spy: ReturnType<typeof vi.spyOn>, name: string): Record<string, unknown>[] {
  return (spy.mock.calls as unknown[])
    .filter((c) => (c as [string, unknown])[0] === name)
    .map((c) => (c as [string, Record<string, unknown>])[1]);
}

let emitSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  emitSpy = vi.spyOn(eventBus, 'emit');
});

afterEach(() => {
  combatManager.cleanupLobby(LOBBY);
  effectStore.cleanupLobby(LOBBY);
  sessionLobbies().delete(LOBBY);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('ABIL-05 crit (production wiring)', () => {
  beforeEach(() => setupFightingPlayer());

  it('a crit_boost player crits a basic attack for double damage', () => {
    applyEffect({ buffType: 'crit_boost', value: 40, durationMs: 10000 });
    vi.spyOn(Math, 'random').mockReturnValue(0);
    combatManager.applyBasicDamageToBoss(LOBBY, P);
    const hits = emitsOf(emitSpy, 'combat:boss_damaged');
    expect(hits[0]).toMatchObject({ damage: 40, isCrit: true });
  });

  it('does not crit when the roll misses', () => {
    applyEffect({ buffType: 'crit_boost', value: 40, durationMs: 10000 });
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    combatManager.applyBasicDamageToBoss(LOBBY, P);
    const hits = emitsOf(emitSpy, 'combat:boss_damaged');
    expect(hits[0].damage).toBe(20);
    expect(hits[0].isCrit).toBeUndefined();
  });

  it('crit hit then non-crit damage-boost bonus (D-02)', () => {
    applyEffect({ buffType: 'crit_boost', value: 100, durationMs: 10000 });
    applyEffect({ abilityId: 'other', buffType: 'damage_boost', value: 50, durationMs: 10000 });
    vi.spyOn(Math, 'random').mockReturnValue(0);
    combatManager.applyBasicDamageToBoss(LOBBY, P);
    const hits = emitsOf(emitSpy, 'combat:boss_damaged');
    expect(hits).toHaveLength(2);
    expect(hits[0]).toMatchObject({ damage: 40, isCrit: true });
    expect(hits[1].damage).toBe(20);
    expect(hits[1].isCrit).toBeUndefined();
  });

  it('ability damage can crit', () => {
    applyEffect({ buffType: 'crit_boost', value: 100, durationMs: 10000 });
    vi.spyOn(Math, 'random').mockReturnValue(0);
    applyEffect({ effectType: 'damage', abilityId: 'dmg', value: 90 });
    const hits = emitsOf(emitSpy, 'combat:boss_damaged');
    expect(hits[0]).toMatchObject({ damage: 180, isCrit: true });
  });

  it('never crits without a crit buff', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    combatManager.applyBasicDamageToBoss(LOBBY, P);
    const hits = emitsOf(emitSpy, 'combat:boss_damaged');
    expect(hits[0].damage).toBe(20);
    expect(hits[0].isCrit).toBeUndefined();
  });
});

describe('ABIL-06 dodge (production wiring)', () => {
  beforeEach(() => setupFightingPlayer());

  it('a dodge leaves HP and shields untouched and emits player_dodged', () => {
    applyEffect({ buffType: 'dodge', value: 50, durationMs: 10000 });
    applyEffect({ effectType: 'shield', abilityId: 'paladin_holy_shield', value: 40 });
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    combatManager.applyDamageToPlayer(LOBBY, P, 30);
    expect(emitsOf(emitSpy, 'combat:player_dodged')).toHaveLength(1);
    expect(emitsOf(emitSpy, 'combat:player_damaged')).toHaveLength(0);
    expect(emitsOf(emitSpy, 'combat:shield_absorbed')).toHaveLength(0);
    expect(combatManager.getCombatState(LOBBY)!.players.get(P)!.hp).toBe(100);
    expect(effectStore.getShieldTotal(LOBBY, P)).toBe(40);
  });

  it('a failed dodge roll falls through to the shield', () => {
    applyEffect({ buffType: 'dodge', value: 50, durationMs: 10000 });
    applyEffect({ effectType: 'shield', abilityId: 'paladin_holy_shield', value: 40 });
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    combatManager.applyDamageToPlayer(LOBBY, P, 30);
    expect(emitsOf(emitSpy, 'combat:player_dodged')).toHaveLength(0);
    expect(emitsOf(emitSpy, 'combat:shield_absorbed')[0]).toMatchObject({ absorbed: 30 });
  });

  it('the client-reported damage path routes through the same interceptor', () => {
    const src = fs.readFileSync('server/gameState.ts', 'utf8');
    expect(src).toContain('combatManager.applyDamageToPlayer(');
  });
});

describe('ABIL-09 layered shields (production wiring)', () => {
  beforeEach(() => setupFightingPlayer());

  it('holy 40 + divine 30 absorb 70 of a 100 hit', () => {
    applyEffect({ effectType: 'shield', abilityId: 'paladin_holy_shield', value: 40 });
    applyEffect({ effectType: 'shield', abilityId: 'paladin_divine_intervention', value: 30 });
    combatManager.applyDamageToPlayer(LOBBY, P, 100);
    expect(emitsOf(emitSpy, 'combat:shield_absorbed')[0]).toMatchObject({
      absorbed: 70,
      shieldRemaining: 0,
    });
    expect(emitsOf(emitSpy, 'combat:player_damaged')[0]).toMatchObject({ damage: 30 });
  });
});

describe('ABIL-08 attack slow (production wiring)', () => {
  it('Aura of Dread lengthens the boss attack interval until it expires', () => {
    vi.useFakeTimers();
    setupFightingPlayer();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const attack = vi
      .spyOn(combatManager as unknown as { performBossAttack: () => void }, 'performBossAttack')
      .mockImplementation(() => {});
    const schedule = () =>
      (combatManager as unknown as { scheduleNextAttack: (l: string) => void }).scheduleNextAttack(
        LOBBY
      );

    applyEffect({
      effectType: 'debuff',
      abilityId: 'oathbreaker_aura_of_dread',
      debuffType: 'attack_slow',
      value: 40,
      durationMs: 8000,
    });
    schedule();
    vi.advanceTimersByTime(6999);
    expect(attack).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(attack).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(8000); // debuff expires
    schedule();
    vi.advanceTimersByTime(5000);
    expect(attack).toHaveBeenCalledTimes(2);
  });
});

describe('ABIL-07 cooldown reduction (production wiring)', () => {
  const WIZ = 'wizard-player';

  beforeEach(() => {
    sessionLobbies().set(LOBBY, {
      id: LOBBY,
      players: [{ id: WIZ, name: 'Wiz', avatar: 'wizard' }],
    });
    vi.spyOn(classMasteryManager, 'getUnlockedAbilities').mockReturnValue([
      'class_ability_1',
      'class_ability_2',
    ] as never);
    setupFightingPlayer(WIZ);
  });

  it('Time Warp shortens cooldowns started while it is active', () => {
    applyEffect({
      playerId: WIZ,
      targetIds: [WIZ],
      buffType: 'cooldown_reduction',
      value: 30,
      durationMs: 10000,
    });
    expect(abilityManager.useAbility(LOBBY, WIZ, 'wizard_arcane_missile').success).toBe(true);
    const started = emitsOf(emitSpy, 'ability:cooldown_started');
    expect(started[0]).toMatchObject({ abilityId: 'wizard_arcane_missile', durationMs: 5600 });
  });

  it('Time Warp does not discount its own cooldown', () => {
    expect(abilityManager.useAbility(LOBBY, WIZ, 'wizard_time_warp').success).toBe(true);
    const started = emitsOf(emitSpy, 'ability:cooldown_started');
    expect(started[0]).toMatchObject({ abilityId: 'wizard_time_warp', durationMs: 35000 });
  });
});

describe('D-14 effect snapshot', () => {
  it('snapshot lists active buffs and debuffs with remaining time', () => {
    applyEffect({ buffType: 'crit_boost', value: 40, durationMs: 10000 });
    applyEffect({
      effectType: 'debuff',
      abilityId: 'oathbreaker_aura_of_dread',
      debuffType: 'attack_slow',
      value: 40,
      durationMs: 8000,
    });
    const snap = effectStore.snapshot(LOBBY);
    expect(snap).toHaveLength(2);
    for (const e of snap) expect(e.remainingMs).toBeGreaterThan(0);
  });
});
