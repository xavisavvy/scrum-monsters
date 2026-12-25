import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createBossFromTickets, initializeCombatForTicket } from './bossFactory';
import { combatManager } from './domains';
import { BOSS_BEHAVIORS } from './domains/boss-ai';
import { computeBossMaxHp, expectedRoundMsFor } from './domains/bossHp';
import { mulberry32 } from './sim/rng';
import { BOSS_INTRO_MS } from '@shared/bossTypes';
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

describe('createBossFromTickets boss pick (Phase 59 D-12 to D-14)', () => {
  const tickets = [ticket('a')];
  const beast = BOSS_BEHAVIORS['scope-creep-beast'];
  const saved = { unlockTicket: beast.unlockTicket, available: beast.available };
  // A developer's own override mustn't change what these tests pick from.
  beforeEach(() => vi.stubEnv('DEV_FORCE_BOSS', ''));
  afterEach(() => {
    Object.assign(beast, saved);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  const spritesFor = (options: Parameters<typeof createBossFromTickets>[2]) => {
    const rng = mulberry32(59);
    return new Set(
      Array.from({ length: 200 }, () => createBossFromTickets(tickets, 1, { rng, ...options }).sprite),
    );
  };

  it('keeps a locked boss out until its unlock ticket', () => {
    beast.unlockTicket = 3;
    expect(spritesFor({ ticketNumber: 2 }).has(beast.sprite)).toBe(false);
    expect(spritesFor({ ticketNumber: 3 }).has(beast.sprite)).toBe(true);
    // No options means the first ticket.
    vi.spyOn(Math, 'random').mockImplementation(mulberry32(59));
    const firstTicket = Array.from({ length: 200 }, () => createBossFromTickets(tickets).sprite);
    expect(firstTicket).not.toContain(beast.sprite);
  });

  it('never picks the previous boss', () => {
    expect(spritesFor({ previousSprite: beast.sprite }).has(beast.sprite)).toBe(false);
  });

  it('keeps an unavailable boss out at every ticket', () => {
    beast.available = false;
    for (let ticketNumber = 1; ticketNumber <= 10; ticketNumber++) {
      expect(spritesFor({ ticketNumber }).has(beast.sprite)).toBe(false);
    }
  });
});

describe('createBossFromTickets with DEV_FORCE_BOSS', () => {
  const tickets = [ticket('a')];
  const beast = BOSS_BEHAVIORS['scope-creep-beast'];
  const saved = { unlockTicket: beast.unlockTicket, available: beast.available };
  beforeEach(() => {
    vi.stubEnv('DEV_FORCE_BOSS', beast.bossType);
    Object.assign(beast, { unlockTicket: 3, available: false });
  });
  afterEach(() => {
    Object.assign(beast, saved);
    vi.unstubAllEnvs();
  });

  it.each(['development', 'test'])(
    'makes every boss that one in %s, past availability, the gate and no-repeat',
    (nodeEnv) => {
      vi.stubEnv('NODE_ENV', nodeEnv);
      for (let ticketNumber = 1; ticketNumber <= 10; ticketNumber++) {
        const boss = createBossFromTickets(tickets, 1, { ticketNumber, previousSprite: beast.sprite });
        expect(boss.sprite).toBe(beast.sprite);
      }
    },
  );

  it.each([
    ['production', 'production'],
    ['unset', undefined],
    ['staging', 'staging'],
    ['Development', 'Development'],
  ])('ignores it when NODE_ENV is %s', (_label, nodeEnv) => {
    vi.stubEnv('NODE_ENV', nodeEnv);
    const sprites = Array.from({ length: 50 }, () => createBossFromTickets(tickets).sprite);
    expect(sprites).not.toContain(beast.sprite);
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
    expect(combatBoss.maxHp).toBe(computeBossMaxHp({ classes: [...lobby.players].filter((p: any) => p.team !== 'spectators').map((p: any) => p.avatarClass), expectedRoundMs: expectedRoundMsFor(undefined), bossHpMultiplier: combatBoss.bossType ? BOSS_BEHAVIORS[combatBoss.bossType].hpMultiplier : undefined })); // 3 active voters
    expect(lobby.boss!.maxHealth).toBe(combatBoss.maxHp);
    expect(lobby.boss!.currentHealth).toBe(combatBoss.hp);
  });

  it('does not scale the boss up on later tickets (55.1 D-09)', () => {
    lobby = build();
    initializeCombatForTicket(lobby, 0, combatManager);
    const first = lobby.boss!.maxHealth;
    initializeCombatForTicket(lobby, 2, combatManager);
    expect(lobby.boss!.maxHealth).toBe(first);
  });

  it('passes an intro hold on to combat', () => {
    lobby = build();
    const combat = {
      cleanupLobby: vi.fn(),
      initializeCombat: vi.fn(),
      getCombatState: vi.fn(() => undefined),
    };
    initializeCombatForTicket(lobby, 1, combat, { holdMs: BOSS_INTRO_MS });
    expect(combat.initializeCombat.mock.calls[0][4]).toEqual({ expectedRoundMs: 90_000, holdMs: BOSS_INTRO_MS });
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
      { expectedRoundMs: 90_000 },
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

describe('initializeCombatForTicket timer scaling (55.1 D-09)', () => {
  it('gives a 5-minute-timer lobby a tougher boss than the default', () => {
    const mk = (timerSettings?: unknown) => ({
      id: `lobby-timer-${Math.random()}`,
      players: [
        { id: 'p1', team: 'developers' },
        { id: 'p2', team: 'developers' },
      ],
      boss: { sprite: BOSS_BEHAVIORS['bug-hydra'].sprite, maxHealth: 1, currentHealth: 1, defeated: false },
      timerSettings,
    }) as unknown as Lobby;
    const a = mk();
    const b = mk({ enabled: true, durationMinutes: 5 });
    initializeCombatForTicket(a, 0, combatManager);
    initializeCombatForTicket(b, 0, combatManager);
    expect(b.boss!.maxHealth / a.boss!.maxHealth).toBeCloseTo(150 / 90, 1);
    combatManager.cleanupLobby(a.id);
    combatManager.cleanupLobby(b.id);
  });
});
