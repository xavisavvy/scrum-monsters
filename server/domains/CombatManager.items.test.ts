/**
 * What the Phase 60 items ask of a fight: the Bomb's damage (D-10) and the Revive Token
 * (D-11). Real CombatManager, EffectStore and BossAI under fake timers.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createBossHarness, type BossHarness, type BossHarnessOptions } from '../test/bossHarness';

let h: BossHarness | undefined;

afterEach(() => {
  h?.stop();
  h = undefined;
});

/** p0 uses the items. Nobody votes unless asked, so the boss hits nobody. */
const fight = (opts: Partial<BossHarnessOptions> = {}): BossHarness =>
  (h = createBossHarness({
    bossType: 'bug-hydra',
    classes: ['warrior', 'cleric', 'rogue', 'monk'],
    autoVote: false,
    ...opts,
  }));

const down = (f: BossHarness, playerId: string) => f.combat.downPlayer(f.lobbyId, playerId);
const candidate = (f: BossHarness) => f.combat.tokenReviveCandidate(f.lobbyId, 'p0');
const token = (f: BossHarness) => f.combat.reviveByToken(f.lobbyId, 'p0');

describe('Revive Token: who comes back (D-11)', () => {
  it('picks the ally who went down first', () => {
    const f = fight();
    down(f, 'p3');
    f.advance(1000);
    down(f, 'p1');
    expect(candidate(f)).toEqual({ targetId: 'p3' });
  });

  it('goes by lobby order when two went down at once', () => {
    const f = fight();
    down(f, 'p3');
    down(f, 'p2');
    expect(candidate(f)).toEqual({ targetId: 'p2' });
  });

  it('skips an ally already revived, even with the least time left', () => {
    const f = fight();
    down(f, 'p1');
    token(f);
    down(f, 'p1');
    f.advance(1000);
    down(f, 'p2');
    expect(candidate(f)).toEqual({ targetId: 'p2' });
  });

  it('passes over someone who moved to Spectators while down', () => {
    const f = fight();
    down(f, 'p3');
    f.advance(1000);
    down(f, 'p1');
    const team = vi.spyOn(f.combat as unknown as { getPlayerTeam: (l: string, p: string) => string }, 'getPlayerTeam');
    team.mockImplementation((_lobbyId, id) => (id === 'p1' ? 'developers' : 'spectators'));
    expect(candidate(f)).toEqual({ targetId: 'p1' });
    team.mockReturnValue('spectators');
    expect(candidate(f)).toEqual({ refusal: 'nobody_down' });
  });

  it('never picks a ghost', () => {
    const f = fight();
    down(f, 'p1');
    f.advance(10_000);
    down(f, 'p2');
    expect(f.player('p1')?.combatState).toBe('ghost');
    expect(candidate(f)).toEqual({ targetId: 'p2' });
  });

  it('never picks the user', () => {
    const f = fight();
    down(f, 'p0');
    expect(candidate(f)).toEqual({ refusal: 'nobody_down' });
    f.advance(1000);
    down(f, 'p1');
    expect(candidate(f)).toEqual({ targetId: 'p1' });
  });

  it('says nobody is down', () => {
    const f = fight();
    expect(candidate(f)).toEqual({ refusal: 'nobody_down' });
    expect(token(f)).toBeNull();
    expect(f.events('combat:player_revived')).toEqual([]);
  });

  it('says none can be revived when only ghosts and revived allies are down', () => {
    const f = fight();
    down(f, 'p1');
    f.advance(10_000);
    down(f, 'p2');
    token(f);
    down(f, 'p2');
    expect(candidate(f)).toEqual({ refusal: 'none_revivable' });
    expect(token(f)).toBeNull();
    expect(f.events('combat:player_revived')).toHaveLength(1);
    expect(f.player('p2')?.combatState).toBe('downed');
  });

  it('says nobody is down when there is no fight', () => {
    const f = fight();
    expect(f.combat.tokenReviveCandidate('no-such-lobby', 'p0')).toEqual({ refusal: 'nobody_down' });
  });
});

describe('Revive Token: coming back', () => {
  it('restores half HP, stops the down timer and names the user once', () => {
    const f = fight();
    down(f, 'p1');

    expect(token(f)).toBe('p1');

    const target = f.player('p1')!;
    expect(target).toMatchObject({
      combatState: 'fighting',
      isDowned: false,
      hasBeenRevived: true,
      hp: Math.floor(target.maxHp * 0.5),
    });
    f.advance(20_000);
    expect(f.events('combat:player_permanently_downed')).toEqual([]);
    expect(f.events('combat:player_revived')).toEqual([
      { lobbyId: f.lobbyId, playerId: 'p1', reviverId: 'p0', newHp: target.hp },
    ]);
  });

  it('cancels a channel on that ally first, and nothing revives them twice', () => {
    const f = fight();
    const order: string[] = [];
    f.bus.on('combat:revival_cancelled', () => { order.push('cancelled'); });
    f.bus.on('combat:player_revived', () => { order.push('revived'); });
    down(f, 'p2');
    expect(f.combat.startRevival(f.lobbyId, 'p1', 'p2')).toBe(true);

    token(f);
    f.advance(5000);

    expect(order).toEqual(['cancelled', 'revived']);
    expect(f.events('combat:revival_cancelled')).toEqual([
      { lobbyId: f.lobbyId, reviverId: 'p1', targetId: 'p2', reason: 'target_state_changed' },
    ]);
  });

  it('leaves the channel revive as it was', () => {
    const f = fight();
    down(f, 'p2');
    f.combat.startRevival(f.lobbyId, 'p1', 'p2');

    f.advance(20_000);

    const target = f.player('p2')!;
    expect(target).toMatchObject({ combatState: 'fighting', hasBeenRevived: true });
    expect(f.events('combat:player_revived')).toEqual([
      { lobbyId: f.lobbyId, playerId: 'p2', reviverId: 'p1', newHp: Math.floor(target.maxHp * 0.5) },
    ]);
    expect(f.events('combat:revival_cancelled')).toEqual([]);
    expect(f.events('combat:player_permanently_downed')).toEqual([]);
  });
});

describe('Bomb damage (D-10)', () => {
  const bomb = (f: BossHarness) => f.combat.applyItemDamageToBoss(f.lobbyId, 'p0', 100);

  it('takes 100 off the boss, as an item hit', () => {
    const f = fight();
    const before = f.boss().hp;
    expect(bomb(f)).toBe(100);
    expect(f.boss().hp).toBe(before - 100);
    expect(f.events('combat:boss_damaged')).toEqual([
      expect.objectContaining({ playerId: 'p0', damage: 100, source: 'item' }),
    ]);
  });

  it('takes 125 off an exposed boss', () => {
    const f = fight();
    f.effects.addDebuff(f.lobbyId, 'p0', 'exposed', 25, 8000);
    const before = f.boss().hp;
    expect(bomb(f)).toBe(125);
    expect(f.boss().hp).toBe(before - 125);
  });

  it('still changes the boss phase', () => {
    const f = fight();
    f.setBossHp(101);
    bomb(f);
    expect(f.events('combat:boss_phase_transition')).not.toEqual([]);
  });

  it('defeats the boss once, and a dead boss takes 0', () => {
    const f = fight();
    f.setBossHp(50);
    bomb(f);
    expect(bomb(f)).toBe(0);
    expect(f.boss().hp).toBe(0);
    expect(f.events('combat:boss_defeated')).toHaveLength(1);
    expect(f.events('combat:boss_damaged')).toHaveLength(1);
  });

  it('takes nothing off a phased-out boss, and shows no miss', () => {
    const f = fight({ bossType: 'heisenbug', autoVote: true });
    for (let i = 0; i < 600 && !f.combat.isPhasedOut(f.lobbyId); i++) f.advance(100);
    expect(f.combat.isPhasedOut(f.lobbyId)).toBe(true);
    const before = f.boss().hp;

    expect(bomb(f)).toBe(0);

    expect(f.boss().hp).toBe(before);
    expect(f.events('combat:attack_missed')).toEqual([]);
  });
});
