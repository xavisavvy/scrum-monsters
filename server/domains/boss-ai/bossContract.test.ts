/**
 * What every registered boss must do (Phase 59 D-23). Both halves loop over the registry,
 * so a new boss is covered by adding it there.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createBossHarness, type BossHarness } from '../../test/bossHarness';
import { BOSS_INTRO_TEXT, BOSS_NAMES } from '../../../shared/bossCopy';
import { BOSS_SPRITES } from '../../../shared/bossTypes';
import type { AvatarClass } from '../../../shared/gameEvents';
import { CombatManager } from '../CombatManager';
import { BOSS_BEHAVIORS } from './boss-definitions';
import type { AttackPattern, BossBehavior, BossPhaseNumber } from './types';

const BOSSES = Object.entries(BOSS_BEHAVIORS) as [BossBehavior['bossType'], BossBehavior][];
const HP_PHASES: BossPhaseNumber[] = [1, 2, 3];
/** Warnings a player must have time to read (debuffs and phase-outs). */
const MIN_MECHANIC_WARNING_MS = 1500;

const idsWhere = (boss: BossBehavior, broken: (p: AttackPattern) => boolean) =>
  boss.patterns.filter(broken).map((p) => p.id);
const isWarnedDamage = (p: AttackPattern) => p.telegraphDurationMs > 0 && p.baseDamage > 0;

describe('boss contract: data', () => {
  it('pattern ids are unique across all bosses', () => {
    const ids = BOSSES.flatMap(([, boss]) => boss.patterns.map((p) => p.id));
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });

  describe.each(BOSSES)('%s', (type, boss) => {
    it('matches the shared identity: type, sprite and name', () => {
      expect({ type: boss.bossType, sprite: boss.sprite, name: boss.name }).toEqual({
        type,
        sprite: BOSS_SPRITES[type],
        name: BOSS_NAMES[type],
      });
    });

    it('has intro text exactly when it unlocks after the first ticket', () => {
      if ((boss.unlockTicket ?? 1) > 1) expect(BOSS_INTRO_TEXT[type]).toBeTruthy();
      else expect(BOSS_INTRO_TEXT[type]).toBeNull();
    });

    it('gives every pattern a weight above 0', () => {
      expect(idsWhere(boss, (p) => !(p.weight > 0))).toEqual([]);
    });

    it.each(HP_PHASES)('has at least 2 patterns in HP phase %i', (phase) => {
      expect(boss.patterns.filter((p) => p.phases.includes(phase)).length).toBeGreaterThanOrEqual(2);
    });

    it('sets targetCount on every multi-target pattern', () => {
      expect(idsWhere(boss, (p) => p.targetMode === 'multi' && !p.targetCount)).toEqual([]);
    });

    it('has at least one warned pattern that deals damage', () => {
      expect(boss.patterns.filter(isWarnedDamage).length).toBeGreaterThan(0);
    });

    it('keeps landing effects off damaging patterns and warns them', () => {
      expect(
        idsWhere(
          boss,
          (p) => !!p.onLand && (p.baseDamage !== 0 || p.telegraphDurationMs < MIN_MECHANIC_WARNING_MS),
        ),
      ).toEqual([]);
    });

    it('drains between 1 and 99 percent', () => {
      expect(
        idsWhere(boss, (p) => !!p.onLand?.some((e) => e.kind === 'drain' && !(e.percent >= 1 && e.percent <= 99))),
      ).toEqual([]);
    });

    it('if it phases out, has a solid stretch, a readable warning and no threat targeting', () => {
      const { phaseOut } = boss;
      if (!phaseOut) return;
      expect(phaseOut.warnMs + phaseOut.durationMs).toBeLessThan(phaseOut.periodMs);
      expect(phaseOut.warnMs).toBeGreaterThanOrEqual(MIN_MECHANIC_WARNING_MS);
      expect(idsWhere(boss, (p) => p.targetMode === 'highest_threat' || p.targetMode === 'lowest_hp')).toEqual([]);
    });
  });
});

const PARTY_SIZES = [1, 2, 5, 8];
const PARTY_CLASSES: AvatarClass[] = [
  'warrior', 'wizard', 'ranger', 'cleric', 'rogue', 'paladin', 'bard', 'oathbreaker',
];
/** The shortest gap one attack loop can leave: the phase 3 interval less its variance. */
const MIN_ATTACK_GAP_MS = 2000 * 0.7;
/** Everything a boss does to a fight. None of it may happen once the fight is over. */
const BOSS_ACTIVITY = [
  'combat:boss_telegraph',
  'combat:player_damaged',
  'combat:player_dodged',
  'combat:shield_absorbed',
  'combat:effect_applied',
] as const;

const ENDINGS: Array<[string, (h: BossHarness) => void]> = [
  ['stopAttackLoops', (h) => h.combat.stopAttackLoops(h.lobbyId)],
  [
    'the boss is defeated',
    (h) => {
      h.setBossHp(1);
      h.attack('p0');
    },
  ],
  ['cleanupLobby', (h) => h.combat.cleanupLobby(h.lobbyId)],
];

describe.each(BOSSES)('boss contract: %s in a fight', (type, boss) => {
  let harness: BossHarness | undefined;
  const start = (size: number) => {
    harness = createBossHarness({ bossType: type, classes: PARTY_CLASSES.slice(0, size) });
    return harness;
  };

  afterEach(() => {
    harness?.stop();
    harness = undefined;
    vi.restoreAllMocks();
  });

  it.each(PARTY_SIZES)('runs exactly one attack loop with %i players', (size) => {
    const attacks: number[] = [];
    const internals = CombatManager.prototype as unknown as { performBossAttack(lobbyId: string): void };
    const perform = internals.performBossAttack;
    vi.spyOn(internals, 'performBossAttack').mockImplementation(function (this: CombatManager, lobbyId) {
      attacks.push(Date.now());
      perform.call(this, lobbyId);
    });

    const h = start(size);
    const revote = () => PARTY_CLASSES.slice(0, size).forEach((_, i) => h.vote(`p${i}`));
    // Changed votes, at the start and mid-fight, must not start another loop.
    revote();
    h.advance(20_000);
    revote();
    h.advance(40_000);

    expect(h.events('combat:battle_started')).toHaveLength(1);
    expect(attacks.length).toBeGreaterThan(5);
    const gaps = attacks.slice(1).map((at, i) => at - attacks[i]);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(MIN_ATTACK_GAP_MS);
  });

  describe.each(ENDINGS)('once %s', (_name, end) => {
    it.each(PARTY_SIZES)('does nothing more and leaves no timers, with %i players', (size) => {
      const h = start(size);
      const warned = boss.patterns.find(isWarnedDamage)!;
      h.advance(10_000);

      // End the fight with a warned hit in the air.
      h.forcePattern(warned.id);
      const inTheAir = () =>
        h.events('combat:boss_telegraph').some((t) => t.message === warned.telegraphMessage && t.delayMs > 0);
      const before = h.events('combat:boss_telegraph').length;
      for (let waited = 0; waited < 60_000; waited += 100) {
        h.advance(100);
        if (h.events('combat:boss_telegraph').length > before && inTheAir()) break;
      }
      expect(inTheAir()).toBe(true);
      expect(h.events('combat:player_damaged').length).toBeGreaterThan(0);

      end(h);
      expect(vi.getTimerCount()).toBe(0);

      const counts = () => BOSS_ACTIVITY.map((name) => h.events(name).length);
      const atEnd = counts();
      h.advance(60_000);
      expect(counts()).toEqual(atEnd);
    });
  });
});
