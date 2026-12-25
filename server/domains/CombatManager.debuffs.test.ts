/**
 * Silence and Drained (Phase 59, D-07 to D-10), played on a patched Bug Hydra so tuning a
 * real boss can't change the rules.
 */
import { describe, it, expect, afterEach } from 'vitest';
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

/** Runs the fight until the boss warns of `id`, then leaves the boss quiet. */
function warn(h: BossHarness, id: string) {
  const before = warnings(h).length;
  h.forcePattern(id);
  for (let waited = 0; warnings(h).length === before; waited += 100) {
    if (waited > 20_000) throw new Error(`${id} was never warned`);
    h.advance(100);
  }
  h.forcePattern('quiet');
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

it('the patch is undone after each test', () => {
  expect(BOSS_BEHAVIORS['bug-hydra'].patterns.map((p) => p.id)).not.toContain('quiet');
});
