import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Lobby } from '../../../shared/gameEvents';
import { createModeProfiles, selectModeProfile, type ModeProfileDeps } from './index';
import { BATTLE_ESTIMATION_RULES } from './estimationRules';
import { BOSS_BEHAVIORS } from '../boss-ai';
import { mulberry32 } from '../../sim/rng';
import { BOSS_INTRO_MS } from '../../../shared/bossTypes';

function makeDeps() {
  const combatManager = {
    cleanupLobby: vi.fn(),
    initializeCombat: vi.fn(),
    getCombatState: vi.fn(() => undefined),
  };
  const deps = {
    combatManager,
    countActiveParticipants: () => 2,
  } as unknown as ModeProfileDeps;
  return { deps, combatManager };
}

function makeLobby(extra: Record<string, unknown> = {}): Lobby {
  return {
    id: 'L1',
    gameMode: 'battle',
    players: [{ id: 'p1', team: 'developers' }],
    tickets: [
      { id: 't1', key: 'A-1', summary: 'one' },
      { id: 't2', key: 'A-2', summary: 'two' },
    ],
    completedTickets: [],
    ...extra,
  } as unknown as Lobby;
}

describe('mode profiles', () => {
  it('registry has exactly battle and simple with the right flags', () => {
    const { deps } = makeDeps();
    const profiles = createModeProfiles(deps);
    expect(Object.keys(profiles).sort()).toEqual(['battle', 'simple']);
    expect(profiles.battle.usesCombat).toBe(true);
    expect(profiles.battle.awardsTicketItems).toBe(true);
    expect(profiles.simple.usesCombat).toBe(false);
    expect(profiles.simple.awardsTicketItems).toBe(false);
  });

  it('selectModeProfile picks by mode and falls back to battle', () => {
    const profiles = createModeProfiles(makeDeps().deps);
    expect(selectModeProfile(profiles, { gameMode: 'simple' })).toBe(profiles.simple);
    expect(selectModeProfile(profiles, {})).toBe(profiles.battle);
    expect(selectModeProfile(profiles, null)).toBe(profiles.battle);
  });

  it('battle.onRoundBegin creates a boss and initialises combat', () => {
    const { deps, combatManager } = makeDeps();
    const lobby = makeLobby();
    createModeProfiles(deps).battle.onRoundBegin(lobby, 0);
    expect(lobby.boss).toBeDefined();
    expect(lobby.boss?.defeated).toBeFalsy();
    expect(lobby.battleModifier).toBe(0);
    expect(typeof lobby.battleStartTime).toBe('number');
    expect(combatManager.initializeCombat).toHaveBeenCalledTimes(1);
  });

  it('battle.onTicketClosed defeats the boss and pre-creates the next one', () => {
    const { deps } = makeDeps();
    const profiles = createModeProfiles(deps);
    const lobby = makeLobby();
    profiles.battle.onRoundBegin(lobby, 0);
    const old = lobby.boss;
    profiles.battle.onTicketClosed(lobby, { hasNext: true });
    expect(old?.defeated).toBe(true);
    expect(old?.currentHealth).toBe(0);
    expect(lobby.boss).toBeDefined();
    expect(lobby.boss).not.toBe(old);

    const last = makeLobby();
    profiles.battle.onRoundBegin(last, 0);
    const boss = last.boss;
    profiles.battle.onTicketClosed(last, { hasNext: false });
    expect(last.boss).toBe(boss);
    expect(last.boss?.defeated).toBe(true);
  });

  it('simple.onRoundBegin wipes stale combat and creates nothing', () => {
    const { deps, combatManager } = makeDeps();
    const lobby = makeLobby({
      gameMode: 'simple',
      boss: { currentHealth: 5, maxHealth: 10, defeated: false },
    });
    createModeProfiles(deps).simple.onRoundBegin(lobby, 0);
    expect(combatManager.cleanupLobby).toHaveBeenCalledTimes(1);
    expect(combatManager.cleanupLobby).toHaveBeenCalledWith('L1');
    expect(combatManager.initializeCombat).not.toHaveBeenCalled();
    expect(lobby.boss).toBeUndefined();
    expect(lobby.battleStartTime).toBeUndefined();
  });

  it('simple.onTicketClosed is a no-op', () => {
    const { deps, combatManager } = makeDeps();
    const lobby = makeLobby({ gameMode: 'simple' });
    createModeProfiles(deps).simple.onTicketClosed(lobby, { hasNext: true });
    expect(lobby.boss).toBeUndefined();
    expect(combatManager.cleanupLobby).not.toHaveBeenCalled();
    expect(combatManager.initializeCombat).not.toHaveBeenCalled();
  });
});

describe('battle boss order (Phase 59 D-12 to D-14)', () => {
  const beast = BOSS_BEHAVIORS['scope-creep-beast'];
  const saved = { unlockTicket: beast.unlockTicket, available: beast.available };
  // A developer's own override mustn't change what these tests pick from.
  beforeEach(() => vi.stubEnv('DEV_FORCE_BOSS', ''));
  afterEach(() => {
    Object.assign(beast, saved);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  const TICKETS = 10;
  const tickets = Array.from({ length: TICKETS }, (_, i) => ({ id: `t${i + 1}`, title: `T${i + 1}` }));
  const battle = () => createModeProfiles(makeDeps().deps).battle;
  const closed = (id: string, bossSprite?: string) => ({ id, bossSprite });

  /**
   * The boss sprite on each ticket of one game. 'close' takes the next boss from
   * ticket close; 'begin' loses it, so round start has to make it.
   */
  function playGame(profile: ReturnType<typeof battle>, lobby: Lobby, path: 'close' | 'begin'): string[] {
    lobby.completedTickets = [];
    const seen: string[] = [];
    for (let i = 0; i < TICKETS; i++) {
      profile.onRoundBegin(lobby, i);
      const sprite = lobby.boss!.sprite;
      seen.push(sprite);
      lobby.completedTickets.push(closed(`t${i + 1}`, sprite) as Lobby['completedTickets'][number]);
      profile.onTicketClosed(lobby, { hasNext: i < TICKETS - 1 });
      if (path === 'begin') lobby.boss = undefined;
    }
    return seen;
  }

  it.each(['close', 'begin'] as const)(
    'holds the gate and never repeats over 500 games (next boss made on round %s)',
    (path) => {
      vi.spyOn(Math, 'random').mockImplementation(mulberry32(59));
      beast.unlockTicket = 3;
      const profile = battle();
      // One lobby for every game, so each after the first is a play-again.
      const lobby = makeLobby({ tickets });
      let earliest = TICKETS + 1;
      let repeats = 0;
      for (let game = 0; game < 500; game++) {
        const seen = playGame(profile, lobby, path);
        const first = seen.indexOf(beast.sprite);
        if (first !== -1) earliest = Math.min(earliest, first + 1);
        repeats += seen.filter((sprite, i) => sprite === seen[i - 1]).length;
      }
      expect(earliest).toBe(3);
      expect(repeats).toBe(0);
    },
  );

  it('keeps an unavailable boss out of a whole game', () => {
    vi.spyOn(Math, 'random').mockImplementation(mulberry32(59));
    beast.available = false;
    const profile = battle();
    const lobby = makeLobby({ tickets });
    for (let game = 0; game < 50; game++) {
      expect(playGame(profile, lobby, 'close')).not.toContain(beast.sprite);
    }
  });

  it('takes the previous boss from the last completed ticket when the boss is missing', () => {
    // A roll of 0 picks the first boss allowed.
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const [first, second] = Object.values(BOSS_BEHAVIORS);
    const lobby = makeLobby({ completedTickets: [closed('t1', first.sprite)] });
    battle().onRoundBegin(lobby, 1);
    expect(lobby.boss!.sprite).toBe(second.sprite);
  });

  it('counts tickets from completed ones, not from the slice left to play', () => {
    beast.unlockTicket = 3;
    // A roll that lands on the beast when ticket 3 is counted right.
    const unlocked = Object.values(BOSS_BEHAVIORS).filter(
      (boss) => boss.available !== false && (boss.unlockTicket ?? 1) <= 3,
    );
    vi.spyOn(Math, 'random').mockReturnValue((unlocked.indexOf(beast) + 0.5) / unlocked.length);
    const lobby = makeLobby({ tickets, completedTickets: [closed('t1'), closed('t2')] });
    battle().onRoundBegin(lobby, 2);
    expect(lobby.boss!.sprite).toBe(beast.sprite);
  });
});

describe('estimation rules (Phase 57)', () => {
  it('battle returns BATTLE_ESTIMATION_RULES', () => {
    const profiles = createModeProfiles(makeDeps().deps);
    expect(profiles.battle.getEstimationRules(makeLobby())).toEqual(BATTLE_ESTIMATION_RULES);
    expect(BATTLE_ESTIMATION_RULES).toEqual({
      revealOnCompletion: 'immediate',
      revealCountdownMs: 0,
      majorityRule: true,
      reconnectGraceMs: 0,
      timeoutRevealsWhenTimerOff: true,
      allowsBreakVote: false,
      finalizeSplitToAnyDeckValue: false,
      clearVoteOnTeamSwitch: false,
    });
  });

  it('simple reveals manually unless autoReveal is on', () => {
    const { simple } = createModeProfiles(makeDeps().deps);
    const base = {
      revealCountdownMs: 3000,
      majorityRule: false,
      reconnectGraceMs: 15000,
      timeoutRevealsWhenTimerOff: false,
      allowsBreakVote: true,
      finalizeSplitToAnyDeckValue: true,
      clearVoteOnTeamSwitch: true,
    };
    expect(simple.getEstimationRules(makeLobby({ gameMode: 'simple' }))).toEqual({
      ...base,
      revealOnCompletion: 'never',
    });
    expect(
      simple.getEstimationRules(
        makeLobby({ gameMode: 'simple', estimationSettings: { autoReveal: false } }),
      ).revealOnCompletion,
    ).toBe('never');
    expect(
      simple.getEstimationRules(
        makeLobby({ gameMode: 'simple', estimationSettings: { autoReveal: true } }),
      ),
    ).toEqual({ ...base, revealOnCompletion: 'countdown' });
  });

  it('selectModeProfile routes a simple lobby to the Simple rules', () => {
    const profiles = createModeProfiles(makeDeps().deps);
    const lobby = makeLobby({ gameMode: 'simple' });
    expect(selectModeProfile(profiles, lobby).getEstimationRules(lobby).majorityRule).toBe(false);
  });
});

describe('boss introduction (Phase 59 D-15)', () => {
  const beast = BOSS_BEHAVIORS['scope-creep-beast'];
  const saved = { unlockTicket: beast.unlockTicket, available: beast.available };
  // Forces every boss to be the patched one, so the pick can't vary.
  beforeEach(() => {
    vi.stubEnv('DEV_FORCE_BOSS', beast.bossType);
    beast.unlockTicket = 3;
  });
  afterEach(() => {
    Object.assign(beast, saved);
    vi.unstubAllEnvs();
  });

  it('holds the round the first time a new boss appears, and not the second', () => {
    const { deps, combatManager } = makeDeps();
    const battle = createModeProfiles(deps).battle;
    const lobby = makeLobby();

    expect(battle.onRoundBegin(lobby, 0)).toEqual({ introMs: BOSS_INTRO_MS });
    expect(lobby.seenBossIntros).toEqual([beast.sprite]);
    expect(combatManager.initializeCombat.mock.calls[0][4]).toMatchObject({ holdMs: BOSS_INTRO_MS });

    expect(battle.onRoundBegin(lobby, 1)).toBeUndefined();
    expect(lobby.seenBossIntros).toEqual([beast.sprite]);
    expect(combatManager.initializeCombat.mock.calls[1][4]).not.toHaveProperty('holdMs');
  });

  it('introduces nothing for a boss available from ticket 1', () => {
    beast.unlockTicket = saved.unlockTicket;
    const lobby = makeLobby();
    expect(createModeProfiles(makeDeps().deps).battle.onRoundBegin(lobby, 0)).toBeUndefined();
    expect(lobby.seenBossIntros ?? []).toEqual([]);
  });

  it('introduces nothing in Simple', () => {
    const lobby = makeLobby({ gameMode: 'simple' });
    expect(createModeProfiles(makeDeps().deps).simple.onRoundBegin(lobby, 0)).toBeUndefined();
    expect(lobby.seenBossIntros).toBeUndefined();
  });
});
