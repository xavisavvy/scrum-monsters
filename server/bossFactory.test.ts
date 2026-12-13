import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createBossFromTickets, initializeCombatForTicket } from './bossFactory';
import { combatManager } from './domains';
import { BOSS_BEHAVIORS } from './domains/boss-ai';
import type { JiraTicket, Lobby } from '@shared/gameEvents';

const ticket = (id: string) => ({ id, title: id, description: '' }) as JiraTicket;

describe('createBossFromTickets', () => {
  afterEach(() => vi.restoreAllMocks());

  it('scales health by ticket count and sqrt of participants', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const boss = createBossFromTickets([ticket('a'), ticket('b'), ticket('c')], 4);
    const first = Object.values(BOSS_BEHAVIORS)[0];
    expect(boss.maxHealth).toBe(600);
    expect(boss.currentHealth).toBe(600);
    expect(boss.maxPhases).toBe(3);
    expect(boss.phase).toBe(1);
    expect(boss.defeated).toBe(false);
    expect(boss.sprite).toBe(first.sprite);
    expect(boss.name).toContain(first.name);
    expect(boss.name).toContain('(4 Warriors)');
    expect(boss.name).toContain('3 Challenges');
    expect(boss.id).toHaveLength(13);
  });

  it('uses the singular for one ticket and omits the warriors suffix for one participant', () => {
    const boss = createBossFromTickets([ticket('a')]);
    expect(boss.maxHealth).toBe(100);
    expect(boss.name).toContain('1 Challenge');
    expect(boss.name).not.toContain('Challenges');
    expect(boss.name).not.toContain('Warriors');
  });
});

describe('initializeCombatForTicket: one boss-HP model', () => {

  // Phase 54-14 tuning gave every boss an hpMultiplier; these tests check the base HP formula,
  // so run them with a neutral multiplier.
  const savedHpMultipliers = new Map<string, number | undefined>();
  beforeEach(() => {
    for (const [k, b] of Object.entries(BOSS_BEHAVIORS)) {
      savedHpMultipliers.set(k, b.hpMultiplier);
      b.hpMultiplier = 1;
    }
  });
  afterEach(() => {
    for (const [k, b] of Object.entries(BOSS_BEHAVIORS)) b.hpMultiplier = savedHpMultipliers.get(k);
  });
  let lobby: Lobby;

  function build(): Lobby {
    const l = {
      id: `bf-${Math.random().toString(36).slice(2, 10)}`,
      players: [
        { id: 'd1', team: 'developers' },
        { id: 'd2', team: 'developers' },
        { id: 'q1', team: 'qa' },
      ],
      tickets: [ticket('t1')],
    } as unknown as Lobby;
    l.boss = createBossFromTickets(l.tickets, 3);
    return l;
  }

  afterEach(() => {
    if (lobby) combatManager.cleanupLobby(lobby.id);
  });

  it('copies the combat boss HP onto lobby.boss, replacing the estimation formula', () => {
    lobby = build();
    expect(lobby.boss!.maxHealth).toBe(173); // 100 x 1 ticket x sqrt(3)
    initializeCombatForTicket(lobby, 0, combatManager);
    const combatBoss = combatManager.getCombatState(lobby.id)!.boss!;
    expect(combatBoss.maxHp).toBe(3000); // 1000 x 3 active players
    expect(lobby.boss!.maxHealth).toBe(combatBoss.maxHp);
    expect(lobby.boss!.currentHealth).toBe(combatBoss.hp);
  });

  it('scales the boss up on later tickets', () => {
    lobby = build();
    initializeCombatForTicket(lobby, 2, combatManager);
    expect(lobby.boss!.maxHealth).toBe(4200); // 3000 x (1 + 2 x 0.2)
  });

  it('cleans up before initialising, with players mapped to id and team', () => {
    lobby = build();
    const calls: string[] = [];
    const combat = {
      cleanupLobby: vi.fn(() => calls.push('cleanup')),
      initializeCombat: vi.fn(() => calls.push('init')),
      getCombatState: vi.fn(() => ({ boss: { maxHp: 50, hp: 40 } }) as never),
    };
    initializeCombatForTicket(lobby, 1, combat);
    expect(calls).toEqual(['cleanup', 'init']);
    expect(combat.initializeCombat).toHaveBeenCalledWith(
      lobby.id,
      [{ id: 'd1', team: 'developers' }, { id: 'd2', team: 'developers' }, { id: 'q1', team: 'qa' }],
      1,
      lobby.boss!.sprite,
    );
    expect(lobby.boss!.maxHealth).toBe(50);
    expect(lobby.boss!.currentHealth).toBe(40);
  });

  it('clears a stale defeated flag on the projection when the new combat boss is alive', () => {
    lobby = build();
    lobby.boss!.defeated = true;
    initializeCombatForTicket(lobby, 0, combatManager);
    expect(lobby.boss!.defeated).toBe(false);
  });
});
