import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CombatManager } from './CombatManager';
import { ScopedEventBus } from '../events';
import { TeamType } from '../../shared/gameEvents';

/** Plan 55.1-16: minion/spectator heal cap (D-10) and damage scaling + cap (D-11). */
describe('CombatManager minion balance', () => {
  let eventBus: ScopedEventBus;
  let cm: CombatManager;
  let rollValue: number;
  const LOBBY = 'lobby1';

  const build = (voters: number, spectators: number) => {
    const players: Array<{ id: string; team: TeamType }> = [];
    for (let i = 0; i < voters; i++) players.push({ id: `dev${i}`, team: 'developers' });
    for (let i = 0; i < spectators; i++) players.push({ id: `spectator${i}`, team: 'spectators' });
    cm.initializeCombat(LOBBY, players, 0);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    eventBus = new ScopedEventBus();
    rollValue = 0.1; // < 0.5 attack
    cm = new CombatManager({
      eventBus,
      getPlayerTeam: (_l, id) => (id.startsWith('spectator') ? 'spectators' : 'developers'),
      getPlayerClass: () => 'ranger',
      rng: () => rollValue,
    });
  });

  afterEach(() => {
    cm.cleanupLobby(LOBBY);
    vi.useRealTimers();
  });

  const act = (id: string) =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (cm as any).performMinionAction(LOBBY, id);

  describe('heal cap', () => {
    it('caps minion heals at 10% of max HP per round', () => {
      build(4, 2);
      const boss = cm.getCombatState(LOBBY)!.boss!;
      boss.maxHp = 1000;
      boss.hp = 500;
      const heals: number[] = [];
      eventBus.on('combat:minion_heal_boss' as never, ((e: { healAmount: number }) => heals.push(e.healAmount)) as never);
      rollValue = 0.6; // heal branch
      for (let i = 0; i < 10; i++) act('spectator0');
      expect(heals.reduce((a, b) => a + b, 0)).toBe(100);
      expect(boss.hp).toBe(600);
      expect(heals).toHaveLength(4); // 25 x 4, then dropped
    });

    it('shares the cap with spectator click-heals', () => {
      build(4, 2);
      const boss = cm.getCombatState(LOBBY)!.boss!;
      boss.maxHp = 1000;
      boss.hp = 500;
      expect(cm.applySpectatorHealToBoss(LOBBY, 80).healAmount).toBe(80);
      expect(cm.applySpectatorHealToBoss(LOBBY, 80).healAmount).toBe(20);
      expect(cm.applySpectatorHealToBoss(LOBBY, 80).healAmount).toBe(0);
      rollValue = 0.6;
      const heals: number[] = [];
      eventBus.on('combat:minion_heal_boss' as never, ((e: { healAmount: number }) => heals.push(e.healAmount)) as never);
      act('spectator0');
      expect(heals).toEqual([]);
      expect(boss.hp).toBe(600);
    });

    it('resets on a new ticket', () => {
      build(4, 2);
      cm.getCombatState(LOBBY)!.boss!.hp = 1;
      cm.applySpectatorHealToBoss(LOBBY, 10_000);
      expect(cm.getCombatState(LOBBY)!.healedThisRound).toBeGreaterThan(0);
      build(4, 2);
      expect(cm.getCombatState(LOBBY)!.healedThisRound).toBe(0);
    });
  });

  describe('damage scaling and cap', () => {
    const hitFor = (voters: number, spectators: number): number => {
      build(voters, spectators);
      const dmg: number[] = [];
      eventBus.on('combat:minion_attack' as never, ((e: { damage: number }) => dmg.push(e.damage)) as never);
      act('spectator0');
      cm.cleanupLobby(LOBBY);
      return dmg[0];
    };

    it('scales per-hit damage by voters / (2 x spectators), clamped 0.4..1', () => {
      expect(hitFor(4, 2)).toBe(15);
      expect(hitFor(4, 4)).toBe(8);
      expect(hitFor(2, 8)).toBe(6);
    });

    it('does not divide by zero with a single voter', () => {
      expect(hitFor(1, 0 + 1)).toBe(8);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const hit = (cm as any).minionHitDamage({ players: new Map(), minions: new Map() });
      expect(Number.isFinite(hit)).toBe(true);
      expect(hit).toBeGreaterThanOrEqual(1);
    });

    it('caps total minion damage per interval lobby-wide and resets each interval', () => {
      build(2, 10); // cap max(15, 4) = 15, hit = round(15 x 0.4) = 6 -> two hits fit (12), third would be 18
      const dmg: number[] = [];
      eventBus.on('combat:minion_attack' as never, ((e: { damage: number }) => dmg.push(e.damage)) as never);
      vi.advanceTimersByTime(4000);
      expect(dmg).toEqual([6, 6]);
      vi.advanceTimersByTime(4000);
      expect(dmg).toEqual([6, 6, 6, 6]);
    });
  });
});
