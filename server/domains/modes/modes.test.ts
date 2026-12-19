import { describe, it, expect, vi } from 'vitest';
import type { Lobby } from '../../../shared/gameEvents';
import { createModeProfiles, selectModeProfile, type ModeProfileDeps } from './index';
import { BATTLE_ESTIMATION_RULES } from './estimationRules';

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
