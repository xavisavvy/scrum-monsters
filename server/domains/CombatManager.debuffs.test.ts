/**
 * Silence and Drained (Phase 59, D-07 to D-10), played on a patched Bug Hydra so tuning a
 * real boss can't change the rules.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
// First: it initialises the ClientEventEmitter singleton for the voting test.
import { createEstimationHarness } from '../test/estimationHarness';
import { handleStartBattle, handleSubmitScore } from '../websocket.handlers';
import { combatManager, effectStore } from './index';
import { ScopedEventBus } from '../events';
import { describeCombatRejection } from '../combatRejection';
import { PlayerSilencedError } from '../errors/CombatErrors';
import { CombatManager } from './CombatManager';
import { EffectStore } from './EffectStore';
import { ItemManager } from './ItemManager';
import { createCombatEffectDeps } from './combatEffects';
import { createBossHarness, type BossHarness, type BossHarnessOptions } from '../test/bossHarness';
import { BOSS_BEHAVIORS } from './boss-ai';
import type { AttackPattern, LandingEffect } from './boss-ai/types';

const WARN_MS = 2000;
const SILENCE_MS = 5000;
const DRAIN_MS = 6000;
const SILENCE: LandingEffect = { kind: 'silence', durationMs: SILENCE_MS };
const DRAIN: LandingEffect = { kind: 'drain', percent: 25, durationMs: DRAIN_MS };

const pattern = (id: string, extra: Partial<AttackPattern>): AttackPattern => ({
  id,
  name: id,
  phases: [1, 2, 3],
  weight: 1,
  telegraphMessage: id,
  telegraphDurationMs: WARN_MS,
  visualEffect: 'none',
  attackType: 'special',
  targetMode: 'all',
  baseDamage: 0,
  ...extra,
});

const PATTERNS: AttackPattern[] = [
  /** Does nothing: what the boss is left doing between the attacks a test cares about. */
  pattern('quiet', { telegraphDurationMs: 0 }),
  pattern('silence', { onLand: [SILENCE], targetMode: 'random' }),
  pattern('silence-two', { onLand: [SILENCE], targetMode: 'multi', targetCount: 2 }),
  pattern('drain', { onLand: [DRAIN] }),
  pattern('both', { onLand: [SILENCE, DRAIN], targetMode: 'random' }),
];

let harness: BossHarness | undefined;

function start(options: Partial<BossHarnessOptions> = {}): BossHarness {
  harness = createBossHarness({
    bossType: 'bug-hydra',
    classes: ['ranger', 'warrior', 'cleric'],
    patch: { patterns: PATTERNS },
    ...options,
  });
  harness.forcePattern('quiet');
  return harness;
}

afterEach(() => {
  harness?.stop();
  harness = undefined;
});

const ids = (h: BossHarness) => [...h.combat.getCombatState(h.lobbyId)!.players.keys()];
const silenced = (h: BossHarness) => ids(h).filter((id) => h.effects.isSilenced(h.lobbyId, id));
const drained = (h: BossHarness) => ids(h).filter((id) => h.effects.getDrainPercent(h.lobbyId, id) > 0);
const warnings = (h: BossHarness) => h.events('combat:boss_telegraph');
const debuffEvents = (h: BossHarness, name: 'combat:effect_applied' | 'combat:effect_expired') =>
  h.events(name).filter((e) => e.effectType === 'silenced' || e.effectType === 'drained');

/** Runs the fight until the boss warns of `id`, then forces `then` (the patched 'quiet' pattern). */
function warn(h: BossHarness, id: string, then = 'quiet') {
  const before = warnings(h).length;
  h.forcePattern(id);
  for (let waited = 0; warnings(h).length === before; waited += 100) {
    if (waited > 20_000) throw new Error(`${id} was never warned`);
    h.advance(100);
  }
  h.forcePattern(then);
  return warnings(h)[before];
}

/** Warns of `id` and lets it land. */
function land(h: BossHarness, id: string) {
  const warning = warn(h, id);
  h.advance(WARN_MS);
  return warning;
}

describe('a silence pattern', () => {
  it('warns who and for how long, then silences them for 5 seconds', () => {
    const h = start();
    const warning = warn(h, 'silence-two');

    expect(warning).toMatchObject({ kind: 'silence', effectDurationMs: SILENCE_MS, delayMs: WARN_MS });
    expect(warning.targetIds).toHaveLength(2);
    expect(warning).not.toHaveProperty('effectPercent');
    expect(silenced(h)).toEqual([]);

    h.advance(WARN_MS);
    expect(silenced(h).sort()).toEqual([...warning.targetIds!].sort());
    expect(debuffEvents(h, 'combat:effect_applied').map((e) => [e.playerId, e.effectType])).toEqual(
      warning.targetIds!.map((id) => [id, 'silenced']),
    );

    h.advance(SILENCE_MS - 1);
    expect(silenced(h)).toHaveLength(2);
    h.advance(1);
    expect(silenced(h)).toEqual([]);
    expect(debuffEvents(h, 'combat:effect_expired').map((e) => e.playerId).sort()).toEqual(
      [...warning.targetIds!].sort(),
    );
  });

  it('silences a lone player', () => {
    const h = start({ classes: ['ranger'] });
    land(h, 'silence');
    expect(silenced(h)).toEqual(['p0']);
  });

  it('warns nobody and carries on attacking when nobody can be silenced', () => {
    const h = start({ classes: ['ranger', 'warrior'] });
    h.effects.addPlayerDebuff(h.lobbyId, 'p0', 'silenced', 1, 30_000);
    h.forcePattern('silence');

    h.advance(29_000);
    expect(warnings(h)).toEqual([]);

    h.advance(15_000);
    expect(warnings(h).length).toBeGreaterThan(0);
  });
});

describe('the Meeting Lich (D-07)', () => {
  it.each<[number, number, string, number]>([
    [1, 1, 'meeting-lich-youre-on-mute', 1],
    [3, 0.2, 'meeting-lich-take-it-offline', 2],
  ])('in HP phase %i silences the right number of 5 players', (phase, hpShare, id, count) => {
    const h = (harness = createBossHarness({
      bossType: 'meeting-lich',
      classes: ['ranger', 'warrior', 'cleric', 'rogue', 'wizard'],
    }));
    h.setBossHp(Math.floor(h.boss().maxHp * hpShare));
    expect(h.boss().currentPhase).toBe(phase);

    // A real boss has no 'quiet' pattern, so it stays on this one until the hit lands.
    warn(h, id, id);
    h.advance(WARN_MS);

    expect(silenced(h)).toHaveLength(count);
  });
});

describe('a drain pattern', () => {
  it('warns with the percent, then drains everyone it targets', () => {
    const h = start();
    const warning = warn(h, 'drain');

    expect(warning).toMatchObject({ kind: 'drain', effectPercent: 25, effectDurationMs: DRAIN_MS });
    expect(warning.targetIds).toEqual(['p0', 'p1', 'p2']);

    h.advance(WARN_MS);
    expect(drained(h)).toEqual(['p0', 'p1', 'p2']);
    h.advance(DRAIN_MS);
    expect(drained(h)).toEqual([]);
    expect(debuffEvents(h, 'combat:effect_expired')).toHaveLength(3);
  });

  it('starts its time again on a second hit instead of adding up', () => {
    const h = start();
    land(h, 'drain');
    h.advance(1000);
    land(h, 'drain');

    expect(h.effects.getDrainPercent(h.lobbyId, 'p0')).toBe(25);
    const [entry, ...others] = h.effects.snapshot(h.lobbyId).filter((e) => e.playerId === 'p0');
    expect(others).toEqual([]);
    expect(entry).toMatchObject({ effectType: 'drained', value: 25 });
    // The second hit landed within the last 100 ms, so nearly all of its time is left.
    expect(entry.remainingMs).toBeGreaterThan(DRAIN_MS - 100);
  });
});

describe('dodging a debuff', () => {
  it('rolls once per target, even for a pattern with two effects', () => {
    const h = start({ classes: ['ranger'] });
    h.effects.addBuff(h.lobbyId, 'p0', 'dodge', 100, 60_000);
    land(h, 'both');

    expect(h.events('combat:player_dodged')).toEqual([{ lobbyId: h.lobbyId, playerId: 'p0' }]);
    expect(debuffEvents(h, 'combat:effect_applied')).toEqual([]);
  });

  it('leaves each dodging target without the debuff', () => {
    const h = start();
    for (const id of ['p0', 'p1']) h.effects.addBuff(h.lobbyId, id, 'dodge', 100, 60_000);
    land(h, 'drain');

    expect(h.events('combat:player_dodged').map((e) => e.playerId)).toEqual(['p0', 'p1']);
    expect(drained(h)).toEqual(['p2']);
  });
});

describe('a target that changed during the warning', () => {
  it('is skipped if it left', () => {
    const h = start();
    const [target] = warn(h, 'silence').targetIds!;
    h.leave(target);
    h.advance(WARN_MS);
    expect(debuffEvents(h, 'combat:effect_applied')).toEqual([]);
  });

  it('is skipped if it went down', () => {
    const h = start();
    const [target] = warn(h, 'silence').targetIds!;
    h.combat.downPlayer(h.lobbyId, target);
    h.advance(WARN_MS);
    expect(debuffEvents(h, 'combat:effect_applied')).toEqual([]);
  });

  it('keeps the silence it already has, without a longer one', () => {
    const h = start();
    const [target] = warn(h, 'silence').targetIds!;
    h.effects.addPlayerDebuff(h.lobbyId, target, 'silenced', 1, 60_000);
    h.advance(WARN_MS);

    expect(debuffEvents(h, 'combat:effect_applied')).toHaveLength(1);
    expect(h.effects.snapshot(h.lobbyId)[0].remainingMs).toBe(60_000 - WARN_MS);
  });

  it('is not silenced if it became the last one unsilenced', () => {
    const h = start({ classes: ['ranger', 'warrior'] });
    const [target] = warn(h, 'silence').targetIds!;
    const other = target === 'p0' ? 'p1' : 'p0';
    h.effects.addPlayerDebuff(h.lobbyId, other, 'silenced', 1, 60_000);
    h.advance(WARN_MS);
    expect(silenced(h)).toEqual([other]);
  });

  it('keeps one of two targets unsilenced when the third player leaves', () => {
    const h = start();
    const targets = warn(h, 'silence-two').targetIds!;
    h.leave(ids(h).find((id) => !targets.includes(id))!);
    h.advance(WARN_MS);
    expect(silenced(h)).toEqual([targets[0]]);
  });

  it('still takes the drain when only the silence is ruled out', () => {
    const h = start({ classes: ['ranger', 'warrior'] });
    const [target] = warn(h, 'both').targetIds!;
    h.effects.addPlayerDebuff(h.lobbyId, target === 'p0' ? 'p1' : 'p0', 'silenced', 1, 60_000);
    h.advance(WARN_MS);

    expect(h.effects.isSilenced(h.lobbyId, target)).toBe(false);
    expect(drained(h)).toEqual([target]);
  });
});

describe('how a debuff ends', () => {
  it('is not removed by healing', () => {
    const h = start();
    land(h, 'drain');
    h.player('p0')!.hp = 10;
    h.combat.healParty(h.lobbyId, 'p2');

    expect(h.player('p0')!.hp).toBeGreaterThan(10);
    expect(drained(h)).toContain('p0');
  });

  it('is listed with the time left for a player who rejoins', () => {
    const h = start({ classes: ['ranger'] });
    land(h, 'both');
    h.advance(1000);

    expect(h.effects.snapshot(h.lobbyId)).toEqual([
      expect.objectContaining({ playerId: 'p0', effectType: 'silenced', remainingMs: SILENCE_MS - 1000 }),
      expect.objectContaining({ playerId: 'p0', effectType: 'drained', remainingMs: DRAIN_MS - 1000, value: 25 }),
    ]);
  });

  it.each<[string, (h: BossHarness) => void]>([
    ['the loops stop', (h) => h.combat.stopAttackLoops(h.lobbyId)],
    [
      'the boss is defeated',
      (h) => {
        h.setBossHp(1);
        h.attack('p0');
      },
    ],
    ['combat is cleaned up', (h) => h.combat.cleanupLobby(h.lobbyId)],
  ])('ends when %s, leaving player buffs alone', (_name, end) => {
    const h = start();
    land(h, 'drain');
    h.effects.addBuff(h.lobbyId, 'p1', 'crit_boost', 25, 60_000);

    end(h);

    expect(h.effects.snapshot(h.lobbyId).map((e) => e.effectType)).toEqual(['crit_boost']);
    expect(debuffEvents(h, 'combat:effect_expired')).toHaveLength(3);
  });
});

const SENTENCE = 'You are silenced. Abilities unlock in a few seconds.';
const silence = (h: BossHarness, id: string) =>
  h.effects.addPlayerDebuff(h.lobbyId, id, 'silenced', 1, SILENCE_MS);
const drain = (h: BossHarness, id: string) =>
  h.effects.addPlayerDebuff(h.lobbyId, id, 'drained', 25, 60_000);
const bossHits = (h: BossHarness) => h.events('combat:boss_damaged').map((e) => e.damage);

describe('a silenced player', () => {
  it('cannot cast, starts no cooldown, and casts again after 5 seconds', () => {
    const h = start({ classes: ['ranger'] });
    land(h, 'silence');

    expect(h.cast('p0', 'ranger_volley')).toEqual({ success: false, error: SENTENCE });
    expect(h.events('ability:used')).toEqual([]);
    expect(h.events('ability:effect_applied')).toEqual([]);
    expect(h.events('ability:cooldown_started')).toEqual([]);

    h.advance(SILENCE_MS);
    expect(h.cast('p0', 'ranger_volley')).toEqual({ success: true });
  });

  it('cannot heal or revive the party as a Cleric, and is told the same thing', () => {
    const h = start();
    h.player('p0')!.hp = 10;
    h.combat.downPlayer(h.lobbyId, 'p1');
    silence(h, 'p2');

    let thrown: unknown;
    try {
      h.combat.healParty(h.lobbyId, 'p2');
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(PlayerSilencedError);
    expect(describeCombatRejection(thrown as PlayerSilencedError, 'p2')).toEqual({
      code: 'PLAYER_SILENCED',
      message: SENTENCE,
    });
    expect(h.player('p0')!.hp).toBe(10);
    expect(h.player('p1')!.combatState).toBe('downed');
    expect(h.events('combat:player_healed')).toEqual([]);
    expect(h.events('combat:player_revived')).toEqual([]);

    h.advance(SILENCE_MS);
    h.combat.healParty(h.lobbyId, 'p2');
    expect(h.player('p1')!.combatState).toBe('fighting');
  });

  it('can still attack', () => {
    const h = start();
    silence(h, 'p0');
    expect(h.attack('p0').damage).toBeGreaterThan(0);
  });

  it('can still use an item', () => {
    const h = start();
    const items = new ItemManager({ eventBus: h.bus, combatManager: h.combat, getPlayerClass: () => 'ranger' });
    items.awardItem(h.lobbyId, 'p0', 'heal_potion');
    silence(h, 'p0');
    h.player('p0')!.hp = 10;

    expect(items.useItem(h.lobbyId, 'p0', 'heal_potion')).toEqual({ success: true });
    expect(h.player('p0')!.hp).toBeGreaterThan(10);
  });

  it('can still revive a teammate', () => {
    const h = start();
    h.combat.downPlayer(h.lobbyId, 'p0');
    silence(h, 'p2');

    expect(h.combat.startRevival(h.lobbyId, 'p2', 'p0')).toBe(true);
    h.advance(3000);
    expect(h.player('p0')!.combatState).toBe('fighting');
  });

  it('can still vote', () => {
    vi.useFakeTimers();
    const game = createEstimationHarness({
      host: { name: 'Host', team: 'developers' },
      players: [{ name: 'Dev', team: 'developers' }],
    });
    try {
      handleStartBattle(game.socketFor(game.hostId).socket as never, game.deps);
      effectStore.addPlayerDebuff(game.lobby.id, game.ids.Dev, 'silenced', 1, SILENCE_MS);

      handleSubmitScore(game.socketFor(game.ids.Dev).socket as never, { score: 5 }, game.deps);

      expect(effectStore.isSilenced(game.lobby.id, game.ids.Dev)).toBe(true);
      expect(game.lobby.players.find((p) => p.id === game.ids.Dev)).toMatchObject({
        hasSubmittedScore: true,
        currentScore: 5,
      });
    } finally {
      combatManager.stopAttackLoops(game.lobby.id);
      game.dispose();
      vi.useRealTimers();
    }
  });
});

describe('a drained player', () => {
  const LOBBY = 'drain-lobby';

  /** No class and no mastery, so a hit is exactly 20 before the drain. */
  function plainFight() {
    const bus = new ScopedEventBus();
    const effects = new EffectStore({ eventBus: bus });
    const combat = new CombatManager({
      eventBus: bus,
      ...createCombatEffectDeps({ eventBus: bus, effectStore: effects, rng: () => 0 }).combat,
    });
    combat.initializeCombat(LOBBY, [
      { id: 'p0', team: 'developers' },
      { id: 's0', team: 'spectators' },
    ]);
    effects.addPlayerDebuff(LOBBY, 'p0', 'drained', 25, 60_000);
    return { effects, combat };
  }

  let fight: ReturnType<typeof plainFight> | undefined;
  afterEach(() => {
    fight?.combat.cleanupLobby(LOBBY);
    fight?.effects.cleanupLobby(LOBBY);
    fight = undefined;
  });

  it('deals 15 instead of 20, and 30 on a crit', () => {
    fight = plainFight();
    expect(fight.combat.applyBasicDamageToBoss(LOBBY, 'p0').damage).toBe(15);
    fight.effects.addBuff(LOBBY, 'p0', 'crit_boost', 100, 60_000);
    expect(fight.combat.applyBasicDamageToBoss(LOBBY, 'p0').damage).toBe(30);
  });

  it('hits minions for 15', () => {
    fight = plainFight();
    expect(fight.combat.playerAttackMinion(LOBBY, 'p0', 's0')).toBe(15);
  });

  it("has an ability's own hit reduced once", () => {
    const h = start({ classes: ['ranger'] });
    h.cast('p0', 'ranger_volley');
    const [full] = bossHits(h);

    h.advance(10_000);
    drain(h, 'p0');
    h.cast('p0', 'ranger_volley');
    expect(bossHits(h).slice(1)).toEqual([Math.floor(full * 0.75)]);
  });

  it('gets a damage boost on the reduced hit, which is not reduced again', () => {
    const h = start({ classes: ['ranger'] });
    const full = h.attack('p0').damage;
    drain(h, 'p0');
    h.effects.addBuff(h.lobbyId, 'p0', 'damage_boost', 1.5, 60_000);

    const reduced = h.attack('p0').damage;

    expect(reduced).toBe(Math.floor(full * 0.75));
    expect(bossHits(h).slice(1)).toEqual([reduced, Math.floor(reduced * 0.5)]);
  });

  it('does not weaken a combo or the consensus ultimate', () => {
    fight = plainFight();
    const before = fight.combat.getCombatState(LOBBY)!.boss!.hp;
    expect(fight.combat.applyComboMultiplier(LOBBY, 'ultimate', 100).damage).toBe(100);
    expect(fight.combat.getCombatState(LOBBY)!.boss!.hp).toBe(before - 100);
  });

  it('does not weaken the team attack', () => {
    const h = start({ classes: ['ranger', 'warrior'], autoVote: false });
    const teamAttack = () => {
      h.combat.startCountdown(h.lobbyId);
      h.advance(10_500);
      return h.events('combat:team_attack').at(-1)!.damage;
    };
    const full = teamAttack();
    h.setBossHp(h.boss().maxHp);
    drain(h, 'p0');
    drain(h, 'p1');

    expect(teamAttack()).toBe(full);
  });
});

it('the patch is undone after each test', () => {
  expect(BOSS_BEHAVIORS['bug-hydra'].patterns.map((p) => p.id)).not.toContain('quiet');
});
