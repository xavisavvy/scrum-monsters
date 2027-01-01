import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CombatManager } from './CombatManager';
import { gameLogger } from '../logger';
import { ScopedEventBus } from '../events';
import { BOSS_BEHAVIORS } from './boss-ai/boss-definitions';
import { computeBossMaxHp } from './bossHp';
import { BOSS_INTRO_MS } from '../../shared/bossTypes';

const defaultHp = (voters: number, mult?: number) =>
  computeBossMaxHp({ classes: Array(voters).fill('ranger'), expectedRoundMs: 90_000, bossHpMultiplier: mult ?? BOSS_BEHAVIORS['bug-hydra'].hpMultiplier });
import { TeamType, AvatarClass } from '../../shared/gameEvents';
import {
  CombatNotActiveError,
  PlayerNotInCombatError,
  NotHealerClassError,
  RevivalNotAllowedError,
} from '../errors/CombatErrors';

describe('CombatManager', () => {
  let eventBus: ScopedEventBus;
  let combatManager: CombatManager;
  let getPlayerTeam: (lobbyId: string, playerId: string) => TeamType | null;
  let getPlayerClass: (lobbyId: string, playerId: string) => AvatarClass | null;

  beforeEach(() => {
    eventBus = new ScopedEventBus();

    // Mock team lookup function
    getPlayerTeam = vi.fn((lobbyId: string, playerId: string) => {
      if (playerId.startsWith('qa')) return 'qa';
      if (playerId.startsWith('spectator')) return 'spectators';
      return 'developers';
    });

    // Mock class lookup function
    getPlayerClass = vi.fn((lobbyId: string, playerId: string) => {
      // Default classes for testing
      if (playerId === 'warrior1') return 'warrior';
      if (playerId === 'ranger1') return 'ranger';
      if (playerId === 'wizard1') return 'wizard';
      if (playerId === 'cleric1') return 'cleric';
      if (playerId === 'paladin1') return 'paladin';
      return 'ranger'; // Default to ranger
    });

    combatManager = new CombatManager({ eventBus, getPlayerTeam, getPlayerClass });
  });

  describe('instantiation', () => {
    it('should instantiate with ScopedEventBus dependency', () => {
      expect(combatManager).toBeInstanceOf(CombatManager);
    });

    it('should return null for non-existent combat state', () => {
      const result = combatManager.getCombatState('nonexistent');
      expect(result).toBeUndefined();
    });
  });

  describe('initializeCombat', () => {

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
    it('should initialize combat state with proper boss HP for 3 players', () => {
      const players = [
        { id: 'player1', team: 'developers' as TeamType },
        { id: 'player2', team: 'developers' as TeamType },
        { id: 'qa1', team: 'qa' as TeamType },
      ];

      combatManager.initializeCombat('lobby1', players, 0);
      const state = combatManager.getCombatState('lobby1');

      expect(state).not.toBeUndefined();
      expect(state!.lobbyId).toBe('lobby1');
      expect(state!.boss).toBeDefined();
      expect(state!.boss!.maxHp).toBe(defaultHp(3)); // 3 voters, 90 s default round
      expect(state!.boss!.hp).toBe(defaultHp(3));
      expect(state!.boss!.isEnraged).toBe(false);
    });

    it('should not scale boss HP with ticketIndex (55.1 D-09)', () => {
      const players = [
        { id: 'player1', team: 'developers' as TeamType },
        { id: 'player2', team: 'developers' as TeamType },
      ];

      // ticketIndex no longer changes boss HP
      combatManager.initializeCombat('lobby1', players, 4);
      const state = combatManager.getCombatState('lobby1');

      expect(state!.boss!.maxHp).toBe(defaultHp(2));
      expect(state!.boss!.hp).toBe(defaultHp(2));
    });

    it('should filter out spectators from player count for boss HP', () => {
      const players = [
        { id: 'player1', team: 'developers' as TeamType },
        { id: 'player2', team: 'developers' as TeamType },
        { id: 'spectator1', team: 'spectators' as TeamType },
        { id: 'spectator2', team: 'spectators' as TeamType },
      ];

      combatManager.initializeCombat('lobby1', players, 0);
      const state = combatManager.getCombatState('lobby1');

      // Only 2 non-spectator players
      expect(state!.boss!.maxHp).toBe(defaultHp(2));
    });

    it('should initialize player combat states with maxHp=100', () => {
      const players = [
        { id: 'player1', team: 'developers' as TeamType },
        { id: 'player2', team: 'qa' as TeamType },
      ];

      combatManager.initializeCombat('lobby1', players, 0);
      const state = combatManager.getCombatState('lobby1');

      expect(state!.players.size).toBe(2);

      const player1State = state!.players.get('player1');
      expect(player1State).toBeDefined();
      expect(player1State!.hp).toBe(100);
      expect(player1State!.maxHp).toBe(100);
      expect(player1State!.combatState).toBe('fighting');
      expect(player1State!.hasBeenRevived).toBe(false);
    });

    it('should not include spectators in player combat states', () => {
      const players = [
        { id: 'player1', team: 'developers' as TeamType },
        { id: 'spectator1', team: 'spectators' as TeamType },
      ];

      combatManager.initializeCombat('lobby1', players, 0);
      const state = combatManager.getCombatState('lobby1');

      expect(state!.players.size).toBe(1);
      expect(state!.players.has('player1')).toBe(true);
      expect(state!.players.has('spectator1')).toBe(false);
    });

    it('should emit combat:battle_initialized event', () => {
      const battleInitListener = vi.fn();
      eventBus.on('combat:battle_initialized', battleInitListener);

      const players = [
        { id: 'player1', team: 'developers' as TeamType },
        { id: 'player2', team: 'developers' as TeamType },
      ];

      combatManager.initializeCombat('lobby1', players, 0);

      expect(battleInitListener).toHaveBeenCalledWith({
        lobbyId: 'lobby1',
        bossId: expect.any(String),
        bossMaxHp: defaultHp(2),
      });
    });

    it('should set battleModifier to 1.0 initially', () => {
      const players = [{ id: 'player1', team: 'developers' as TeamType }];

      combatManager.initializeCombat('lobby1', players, 0);
      const state = combatManager.getCombatState('lobby1');

      expect(state!.battleModifier).toBe(1.0);
    });

    it('should store ticketIndex in combat state', () => {
      const players = [{ id: 'player1', team: 'developers' as TeamType }];

      combatManager.initializeCombat('lobby1', players, 5);
      const state = combatManager.getCombatState('lobby1');

      expect(state!.ticketIndex).toBe(5);
    });
  });

  // v6.0 audit INT-3: the spectator heal must change CombatManager's boss HP,
  // or the next real hit overwrites it.
  describe('applySpectatorHealToBoss', () => {
    beforeEach(() => {
      combatManager.initializeCombat('lobby1', [
        { id: 'warrior1', team: 'developers' as TeamType },
        { id: 'spec1', team: 'spectators' as TeamType },
      ], 0);
    });

    it('raises boss HP and emits combat:boss_healed', () => {
      combatManager.applyBasicDamageToBoss('lobby1', 'warrior1');
      const hpAfterHit = combatManager.getCombatState('lobby1')!.boss!.hp;
      const healed = vi.fn();
      eventBus.on('combat:boss_healed', healed);

      const result = combatManager.applySpectatorHealToBoss('lobby1', 3);

      expect(result).toEqual({ healAmount: 3, newHp: hpAfterHit + 3 });
      expect(combatManager.getCombatState('lobby1')!.boss!.hp).toBe(hpAfterHit + 3);
      expect(healed).toHaveBeenCalledWith(expect.objectContaining({
        lobbyId: 'lobby1', healAmount: 3, bossHealth: hpAfterHit + 3,
      }));
    });

    it('survives the next hit (the heal is not overwritten)', () => {
      combatManager.applyBasicDamageToBoss('lobby1', 'warrior1');
      const hpAfterHit = combatManager.getCombatState('lobby1')!.boss!.hp;
      combatManager.applySpectatorHealToBoss('lobby1', 5);

      const { damage, newHp } = combatManager.applyBasicDamageToBoss('lobby1', 'warrior1');

      expect(newHp).toBe(hpAfterHit + 5 - damage);
    });

    it('clamps at max HP and emits nothing when the boss is full', () => {
      const boss = combatManager.getCombatState('lobby1')!.boss!;
      const healed = vi.fn();
      eventBus.on('combat:boss_healed', healed);

      const result = combatManager.applySpectatorHealToBoss('lobby1', 10);

      expect(result).toEqual({ healAmount: 0, newHp: boss.maxHp });
      expect(healed).not.toHaveBeenCalled();
    });

    it('does not revive a defeated boss', () => {
      combatManager.getCombatState('lobby1')!.boss!.hp = 0;

      const result = combatManager.applySpectatorHealToBoss('lobby1', 10);

      expect(result).toEqual({ healAmount: 0, newHp: 0 });
    });
  });

  describe('applyBasicDamageToBoss', () => {
    beforeEach(() => {
      const players = [
        { id: 'warrior1', team: 'developers' as TeamType },
        { id: 'ranger1', team: 'developers' as TeamType },
        { id: 'wizard1', team: 'developers' as TeamType },
        { id: 'cleric1', team: 'qa' as TeamType },
      ];
      combatManager.initializeCombat('lobby1', players, 0);
    });

    it('should reduce boss HP by class base damage for warrior', () => {
      const stateBefore = combatManager.getCombatState('lobby1');
      const bossHpBefore = stateBefore!.boss!.hp;

      const { damage } = combatManager.applyBasicDamageToBoss('lobby1', 'warrior1');

      expect(damage).toBe(15); // Warrior base damage

      const stateAfter = combatManager.getCombatState('lobby1');
      expect(stateAfter!.boss!.hp).toBe(bossHpBefore - 15);
    });

    it('should reduce boss HP by class base damage for ranger', () => {
      const stateBefore = combatManager.getCombatState('lobby1');
      const bossHpBefore = stateBefore!.boss!.hp;

      const { damage } = combatManager.applyBasicDamageToBoss('lobby1', 'ranger1');

      expect(damage).toBe(20); // Ranger base damage

      const stateAfter = combatManager.getCombatState('lobby1');
      expect(stateAfter!.boss!.hp).toBe(bossHpBefore - 20);
    });

    it('should reduce boss HP by class base damage for wizard', () => {
      const stateBefore = combatManager.getCombatState('lobby1');
      const bossHpBefore = stateBefore!.boss!.hp;

      const { damage } = combatManager.applyBasicDamageToBoss('lobby1', 'wizard1');

      expect(damage).toBe(25); // Wizard base damage

      const stateAfter = combatManager.getCombatState('lobby1');
      expect(stateAfter!.boss!.hp).toBe(bossHpBefore - 25);
    });

    it('should reduce boss HP by class base damage for cleric', () => {
      const stateBefore = combatManager.getCombatState('lobby1');
      const bossHpBefore = stateBefore!.boss!.hp;

      const { damage } = combatManager.applyBasicDamageToBoss('lobby1', 'cleric1');

      expect(damage).toBe(12); // Cleric base damage

      const stateAfter = combatManager.getCombatState('lobby1');
      expect(stateAfter!.boss!.hp).toBe(bossHpBefore - 12);
    });

    it('should multiply damage by battleModifier', () => {
      const state = combatManager.getCombatState('lobby1');
      // Manually set battleModifier to 1.5 for testing
      state!.battleModifier = 1.5;

      const { damage } = combatManager.applyBasicDamageToBoss('lobby1', 'ranger1');

      expect(damage).toBe(30); // 20 base * 1.5 modifier
    });

    it('should update threat table with cumulative damage', () => {
      combatManager.applyBasicDamageToBoss('lobby1', 'ranger1');
      combatManager.applyBasicDamageToBoss('lobby1', 'ranger1');
      combatManager.applyBasicDamageToBoss('lobby1', 'wizard1');

      const state = combatManager.getCombatState('lobby1');
      const threatTable = state!.boss!.threatTable;

      expect(threatTable.get('ranger1')?.threat).toBe(40); // 20 + 20
      expect(threatTable.get('wizard1')?.threat).toBe(25); // 25
    });

    it('should emit combat:boss_damaged event', () => {
      const bossDamagedListener = vi.fn();
      eventBus.on('combat:boss_damaged', bossDamagedListener);

      combatManager.applyBasicDamageToBoss('lobby1', 'ranger1');

      const state = combatManager.getCombatState('lobby1');

      expect(bossDamagedListener).toHaveBeenCalledWith({
        lobbyId: 'lobby1',
        playerId: 'ranger1',
        damage: 20,
        bossHealth: state!.boss!.hp,
      });
    });

    it('should throw CombatNotActiveError when no combat active', () => {
      expect(() => {
        combatManager.applyBasicDamageToBoss('nonexistent', 'player1');
      }).toThrow(CombatNotActiveError);
    });

    it('should throw PlayerNotInCombatError when player is downed', () => {
      const state = combatManager.getCombatState('lobby1');
      const playerState = state!.players.get('warrior1');
      playerState!.combatState = 'downed';

      expect(() => {
        combatManager.applyBasicDamageToBoss('lobby1', 'warrior1');
      }).toThrow(PlayerNotInCombatError);
    });

    it('should throw PlayerNotInCombatError when player is ghost', () => {
      const state = combatManager.getCombatState('lobby1');
      const playerState = state!.players.get('warrior1');
      playerState!.combatState = 'ghost';

      expect(() => {
        combatManager.applyBasicDamageToBoss('lobby1', 'warrior1');
      }).toThrow(PlayerNotInCombatError);
    });

    it('should trigger boss phase transition and enrage when HP drops to 66% (Phase 2)', () => {
      const enrageListener = vi.fn();
      const phaseTransitionListener = vi.fn();
      eventBus.on('combat:boss_enraged', enrageListener);
      eventBus.on('combat:boss_phase_transition', phaseTransitionListener);

      const state = combatManager.getCombatState('lobby1');
      // Set boss HP just above 66% (phase 2 threshold)
      state!.boss!.hp = 2700; // 67.5% of 4000
      state!.boss!.maxHp = 4000;

      // Attack to stay above 66%
      combatManager.applyBasicDamageToBoss('lobby1', 'wizard1'); // 25 damage -> 2675 (66.875% still phase 1)

      expect(enrageListener).not.toHaveBeenCalled();
      expect(phaseTransitionListener).not.toHaveBeenCalled();
      expect(state!.boss!.isEnraged).toBe(false);
      expect(state!.boss!.currentPhase).toBe(1);

      // Attack again to cross 66% threshold
      state!.boss!.hp = 2650; // Just above 66%
      combatManager.applyBasicDamageToBoss('lobby1', 'wizard1'); // -> 2625 (65.625% below 66%)

      // Should emit phase transition to phase 2
      expect(phaseTransitionListener).toHaveBeenCalledWith({
        lobbyId: 'lobby1',
        newPhase: 2,
        previousPhase: 1,
        message: expect.any(String),
        bossType: 'bug-hydra',
      });

      // Should also emit enraged for backward compat
      expect(enrageListener).toHaveBeenCalled();
      expect(state!.boss!.isEnraged).toBe(true);
      expect(state!.boss!.currentPhase).toBe(2);
    });

    it('should only enrage once, not on subsequent attacks below 50%', () => {
      const enrageListener = vi.fn();
      eventBus.on('combat:boss_enraged', enrageListener);

      const state = combatManager.getCombatState('lobby1');
      state!.boss!.hp = 2000; // 50% of 4000
      state!.boss!.maxHp = 4000;

      // First attack below 50%
      combatManager.applyBasicDamageToBoss('lobby1', 'ranger1');
      expect(enrageListener).toHaveBeenCalledTimes(1);

      // Second attack - should not trigger again
      combatManager.applyBasicDamageToBoss('lobby1', 'ranger1');
      expect(enrageListener).toHaveBeenCalledTimes(1);
    });

    it('should emit combat:boss_defeated when HP reaches 0', () => {
      const defeatedListener = vi.fn();
      eventBus.on('combat:boss_defeated', defeatedListener);

      const state = combatManager.getCombatState('lobby1');
      state!.boss!.hp = 15; // Just enough for warrior to kill

      combatManager.applyBasicDamageToBoss('lobby1', 'warrior1'); // 15 damage -> 0 HP

      expect(defeatedListener).toHaveBeenCalledWith({
        lobbyId: 'lobby1',
        bossId: state!.boss!.bossId,
      });
    });

    it('should not reduce boss HP below 0', () => {
      const state = combatManager.getCombatState('lobby1');
      state!.boss!.hp = 5;

      combatManager.applyBasicDamageToBoss('lobby1', 'ranger1'); // 20 damage on 5 HP

      expect(state!.boss!.hp).toBe(0); // Should stop at 0, not go negative
    });

    it('MAINT-05a regression: combat:boss_damaged fires EXACTLY once per basic attack (no double-emit)', () => {
      // This test fails on the old code where websocket.ts also emitted combat:boss_damaged manually.
      // After MAINT-05, applyBasicDamageToBoss is the single canonical emitter.
      const bossDamagedSpy = vi.fn();
      eventBus.on('combat:boss_damaged', bossDamagedSpy);

      combatManager.applyBasicDamageToBoss('lobby1', 'ranger1');

      expect(bossDamagedSpy).toHaveBeenCalledTimes(1);
    });

    it('MAINT-05b regression: basic attack triggers checkPhaseTransition when HP crosses 67% threshold', () => {
      // This test fails on the old gameState.attackBoss path which never called checkPhaseTransition.
      // After MAINT-05, applyBasicDamageToBoss delegates checkPhaseTransition correctly.
      const phaseTransitionSpy = vi.fn();
      eventBus.on('combat:boss_phase_transition', phaseTransitionSpy);

      const state = combatManager.getCombatState('lobby1');
      // Set boss HP just above 66% threshold so next attack crosses it
      // 4 players → maxHp = 4000; 66% = 2640; set hp to 2650 (just above)
      state!.boss!.hp = 2650;
      state!.boss!.maxHp = 4000;

      // wizard does 25 damage: 2650 - 25 = 2625 (65.625% — crosses 66% threshold → phase 2)
      const { damage, newHp } = combatManager.applyBasicDamageToBoss('lobby1', 'wizard1');

      expect(damage).toBe(25);
      expect(newHp).toBe(2625);
      expect(phaseTransitionSpy).toHaveBeenCalledTimes(1);
      expect(phaseTransitionSpy).toHaveBeenCalledWith(expect.objectContaining({
        lobbyId: 'lobby1',
        newPhase: 2,
      }));
    });
  });

  describe('cleanupLobby', () => {
    it('should remove combat state for a lobby', () => {
      const players = [{ id: 'player1', team: 'developers' as TeamType }];
      combatManager.initializeCombat('lobby1', players, 0);
      expect(combatManager.getCombatState('lobby1')).not.toBeUndefined();

      combatManager.cleanupLobby('lobby1');
      expect(combatManager.getCombatState('lobby1')).toBeUndefined();
    });

    it('should handle cleanup of non-existent lobby gracefully', () => {
      // Should not throw
      combatManager.cleanupLobby('nonexistent');
    });

    it('should clear boss attack timer on cleanup', () => {
      const players = [{ id: 'player1', team: 'developers' as TeamType }];
      combatManager.initializeCombat('lobby1', players, 0);

      // Start attack loop
      combatManager.startBossAttackLoop('lobby1');

      const state = combatManager.getCombatState('lobby1');
      expect(state!.boss!.attackTimerHandle).toBeDefined();

      // Cleanup should clear timer
      combatManager.cleanupLobby('lobby1');

      // State should be gone
      expect(combatManager.getCombatState('lobby1')).toBeUndefined();
    });
  });

  describe('Boss Attack System', () => {
    beforeEach(() => {
      vi.useFakeTimers();

      const players = [
        { id: 'warrior1', team: 'developers' as TeamType },
        { id: 'ranger1', team: 'developers' as TeamType },
        { id: 'wizard1', team: 'developers' as TeamType },
      ];
      combatManager.initializeCombat('lobby1', players, 0);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    describe('startBossAttackLoop', () => {
      it('should schedule first attack after 3s grace period', () => {
        const telegraphListener = vi.fn();
        const playerDamagedListener = vi.fn();
        eventBus.on('combat:boss_telegraph', telegraphListener);
        eventBus.on('combat:player_damaged', playerDamagedListener);

        combatManager.startBossAttackLoop('lobby1');

        // No attack immediately
        expect(telegraphListener).not.toHaveBeenCalled();
        expect(playerDamagedListener).not.toHaveBeenCalled();

        // Advance past grace period
        vi.advanceTimersByTime(3000);

        // Attack should have occurred (either instant or telegraphed)
        expect(telegraphListener.mock.calls.length + playerDamagedListener.mock.calls.length).toBeGreaterThan(0);
      });

      it('should reschedule attacks with variable timing', () => {
        const playerDamagedListener = vi.fn();
        eventBus.on('combat:player_damaged', playerDamagedListener);

        // Mock Math.random to return 0 (lower bound of variance)
        vi.spyOn(Math, 'random').mockReturnValue(0);

        combatManager.startBossAttackLoop('lobby1');

        // First attack at 3s
        vi.advanceTimersByTime(3000);

        // Build threat by having players attack
        combatManager.applyBasicDamageToBoss('lobby1', 'warrior1');

        // Normal boss (not enraged): 5000ms * (1 - 0.3) = 3500ms minimum
        vi.advanceTimersByTime(3500);

        // At least 2 attacks should have happened
        expect(playerDamagedListener.mock.calls.length).toBeGreaterThanOrEqual(1);
      });

      it('should attack faster when boss is enraged', () => {
        const playerDamagedListener = vi.fn();
        eventBus.on('combat:player_damaged', playerDamagedListener);

        // Build threat
        combatManager.applyBasicDamageToBoss('lobby1', 'warrior1');

        const state = combatManager.getCombatState('lobby1');
        // Manually enrage boss
        state!.boss!.isEnraged = true;

        combatManager.startBossAttackLoop('lobby1');

        // First attack at 3s
        vi.advanceTimersByTime(3000);
        const attackCountAfterFirst = playerDamagedListener.mock.calls.length;

        // Enraged: 3000ms base * (1 + 0.3 variance) = up to 3900ms
        vi.advanceTimersByTime(4000);

        // Should have attacked multiple times
        expect(playerDamagedListener.mock.calls.length).toBeGreaterThan(attackCountAfterFirst);
      });

      it('should stop attack loop when boss HP reaches 0', () => {
        const playerDamagedListener = vi.fn();
        eventBus.on('combat:player_damaged', playerDamagedListener);

        combatManager.startBossAttackLoop('lobby1');

        // First attack
        vi.advanceTimersByTime(3000);

        // Kill boss
        const state = combatManager.getCombatState('lobby1');
        state!.boss!.hp = 0;

        const attackCountAtDeath = playerDamagedListener.mock.calls.length;

        // Advance more time - no new attacks should occur
        vi.advanceTimersByTime(10000);

        expect(playerDamagedListener.mock.calls.length).toBe(attackCountAtDeath);
      });

      it('should stop attack loop on combat cleanup', () => {
        const playerDamagedListener = vi.fn();
        eventBus.on('combat:player_damaged', playerDamagedListener);

        combatManager.startBossAttackLoop('lobby1');

        // First attack
        vi.advanceTimersByTime(3000);

        // Cleanup combat
        combatManager.cleanupLobby('lobby1');

        const attackCountAtCleanup = playerDamagedListener.mock.calls.length;

        // Advance more time - no new attacks should occur
        vi.advanceTimersByTime(10000);

        expect(playerDamagedListener.mock.calls.length).toBe(attackCountAtCleanup);
      });
    });

    describe('Attack Type Selection', () => {
      it('should return valid attack types for normal boss', () => {
        // We need to test the behavior, not internal method
        // Attack types will be visible via events
        const telegraphListener = vi.fn();
        const playerDamagedListener = vi.fn();
        eventBus.on('combat:boss_telegraph', telegraphListener);
        eventBus.on('combat:player_damaged', playerDamagedListener);

        // Build threat
        combatManager.applyBasicDamageToBoss('lobby1', 'warrior1');

        combatManager.startBossAttackLoop('lobby1');

        // Trigger multiple attacks to see variety
        for (let i = 0; i < 10; i++) {
          vi.advanceTimersByTime(6000);
        }

        // Should have received some attacks (mix of instant and telegraphed)
        expect(telegraphListener.mock.calls.length + playerDamagedListener.mock.calls.length).toBeGreaterThan(0);
      });

      it('should use different patterns in phase 2 and phase 3', () => {
        const telegraphListener = vi.fn();
        const playerDamagedListener = vi.fn();
        eventBus.on('combat:boss_telegraph', telegraphListener);
        eventBus.on('combat:player_damaged', playerDamagedListener);

        // Move boss to phase 2 (enraged)
        const state = combatManager.getCombatState('lobby1');
        state!.boss!.hp = Math.floor(state!.boss!.maxHp * 0.5); // Phase 2
        state!.boss!.currentPhase = 2;
        state!.boss!.isEnraged = true;

        combatManager.startBossAttackLoop('lobby1');

        // Run many attack cycles in phase 2
        for (let i = 0; i < 50; i++) {
          vi.advanceTimersByTime(6000);
        }

        // Phase 2 should have attacks (potentially more telegraphed ones)
        expect(playerDamagedListener.mock.calls.length).toBeGreaterThan(0);
      });
    });

    describe('Threat-Based Targeting', () => {
      it('should target highest threat player', () => {
        const playerDamagedListener = vi.fn();
        eventBus.on('combat:player_damaged', playerDamagedListener);

        // Wizard attacks multiple times (highest threat)
        combatManager.applyBasicDamageToBoss('lobby1', 'wizard1'); // 25 damage
        combatManager.applyBasicDamageToBoss('lobby1', 'wizard1'); // 25 damage (50 total)
        combatManager.applyBasicDamageToBoss('lobby1', 'wizard1'); // 25 damage (75 total)

        // Warrior attacks once (lower threat)
        combatManager.applyBasicDamageToBoss('lobby1', 'warrior1'); // 15 damage

        // Mock random to ensure highest threat targeting (70% chance)
        vi.spyOn(Math, 'random').mockReturnValue(0.5); // Within 70% range

        combatManager.startBossAttackLoop('lobby1');
        vi.advanceTimersByTime(3000);

        // Should target wizard1 (highest threat)
        const damagedEvents = playerDamagedListener.mock.calls;
        expect(damagedEvents.length).toBeGreaterThan(0);
        expect(damagedEvents[0][0].playerId).toBe('wizard1');
      });

      it('should use BossAI pattern-based targeting (threat/random/multi)', () => {
        const playerDamagedListener = vi.fn();
        eventBus.on('combat:player_damaged', playerDamagedListener);

        // Build threat table
        combatManager.applyBasicDamageToBoss('lobby1', 'wizard1'); // 25 damage (highest)
        combatManager.applyBasicDamageToBoss('lobby1', 'ranger1'); // 20 damage (second)
        combatManager.applyBasicDamageToBoss('lobby1', 'warrior1'); // 15 damage (third)

        // BossAI patterns use different targeting modes
        combatManager.startBossAttackLoop('lobby1');

        // Run multiple attack cycles to get variety
        for (let i = 0; i < 10; i++) {
          vi.advanceTimersByTime(6000);
        }

        const damagedEvents = playerDamagedListener.mock.calls;
        expect(damagedEvents.length).toBeGreaterThan(0);

        // All attacked players should be valid fighting players
        const damagedPlayerIds = damagedEvents.map(([payload]) => payload.playerId);
        damagedPlayerIds.forEach(playerId => {
          expect(['wizard1', 'ranger1', 'warrior1']).toContain(playerId);
        });
      });

      it('should occasionally target random player', () => {
        const playerDamagedListener = vi.fn();
        eventBus.on('combat:player_damaged', playerDamagedListener);

        // Build threat table
        combatManager.applyBasicDamageToBoss('lobby1', 'wizard1');

        // Mock random to 95% (10% chance for random)
        const randomMock = vi.spyOn(Math, 'random');
        randomMock
          .mockReturnValueOnce(0.3)  // Attack type: light
          .mockReturnValueOnce(0.5)  // Not AoE
          .mockReturnValueOnce(0.95) // Random player (> 0.9)
          .mockReturnValue(0.5);     // Random selection within players

        combatManager.startBossAttackLoop('lobby1');
        vi.advanceTimersByTime(3000);

        const damagedEvents = playerDamagedListener.mock.calls;
        expect(damagedEvents.length).toBeGreaterThan(0);
        // Should target someone (random selection among all fighting players)
        expect(['wizard1', 'ranger1', 'warrior1']).toContain(damagedEvents[0][0].playerId);
      });
    });

    describe('AoE Attacks', () => {
      it('should damage fighting players when boss attacks (BossAI patterns)', () => {
        const playerDamagedListener = vi.fn();
        eventBus.on('combat:player_damaged', playerDamagedListener);

        // Build threat
        combatManager.applyBasicDamageToBoss('lobby1', 'warrior1');

        // BossAI will select patterns based on boss behavior
        // Run boss attack loop and let BossAI select patterns
        combatManager.startBossAttackLoop('lobby1');
        vi.advanceTimersByTime(3000);

        const damagedEvents = playerDamagedListener.mock.calls;

        // Boss should have attacked at least one player
        // (BossAI may select single-target or multi-target patterns)
        expect(damagedEvents.length).toBeGreaterThanOrEqual(1);

        const damagedPlayerIds = damagedEvents.map(([payload]) => payload.playerId);
        // All damaged players should be fighting players
        damagedPlayerIds.forEach(playerId => {
          expect(['warrior1', 'ranger1', 'wizard1']).toContain(playerId);
        });
      });

      it('should NOT damage downed players in AoE', () => {
        const playerDamagedListener = vi.fn();
        eventBus.on('combat:player_damaged', playerDamagedListener);

        // Build threat
        combatManager.applyBasicDamageToBoss('lobby1', 'warrior1');

        // Down the wizard
        const state = combatManager.getCombatState('lobby1');
        const wizardState = state!.players.get('wizard1');
        wizardState!.combatState = 'downed';

        combatManager.startBossAttackLoop('lobby1');

        // Run many attacks
        for (let i = 0; i < 30; i++) {
          vi.advanceTimersByTime(6000);
        }

        const damagedEvents = playerDamagedListener.mock.calls;

        // Wizard should never be damaged
        const wizardDamaged = damagedEvents.some(([payload]) => payload.playerId === 'wizard1');
        expect(wizardDamaged).toBe(false);
      });

      it('should NOT damage ghost players in AoE', () => {
        const playerDamagedListener = vi.fn();
        eventBus.on('combat:player_damaged', playerDamagedListener);

        // Build threat
        combatManager.applyBasicDamageToBoss('lobby1', 'warrior1');

        // Make ranger a ghost
        const state = combatManager.getCombatState('lobby1');
        const rangerState = state!.players.get('ranger1');
        rangerState!.combatState = 'ghost';

        combatManager.startBossAttackLoop('lobby1');

        // Run many attacks
        for (let i = 0; i < 30; i++) {
          vi.advanceTimersByTime(6000);
        }

        const damagedEvents = playerDamagedListener.mock.calls;

        // Ranger should never be damaged
        const rangerDamaged = damagedEvents.some(([payload]) => payload.playerId === 'ranger1');
        expect(rangerDamaged).toBe(false);
      });
    });

    describe('Attack Telegraph', () => {
      it('should use BossAI patterns for attacks', () => {
        const telegraphListener = vi.fn();
        const playerDamagedListener = vi.fn();
        eventBus.on('combat:boss_telegraph', telegraphListener);
        eventBus.on('combat:player_damaged', playerDamagedListener);

        // Build threat
        combatManager.applyBasicDamageToBoss('lobby1', 'warrior1');

        // BossAI will select patterns - run multiple attack cycles
        combatManager.startBossAttackLoop('lobby1');

        // Run several attack cycles to ensure at least one attack happens
        for (let i = 0; i < 5; i++) {
          vi.advanceTimersByTime(6000);
        }

        // Boss should have attacked (either with or without telegraph depending on pattern)
        const attacked = playerDamagedListener.mock.calls.length > 0;
        expect(attacked).toBe(true);

        // If there was a telegraph, it should have proper structure
        if (telegraphListener.mock.calls.length > 0) {
          const firstTelegraph = telegraphListener.mock.calls[0][0];
          expect(firstTelegraph.message).toBeDefined();
          expect(firstTelegraph.delayMs).toBeGreaterThan(0);
          expect(firstTelegraph.bossType).toBe('bug-hydra');
        }
      });

      it('should apply damage after telegraph delay when pattern has telegraph', () => {
        const telegraphListener = vi.fn();
        const playerDamagedListener = vi.fn();
        eventBus.on('combat:boss_telegraph', telegraphListener);
        eventBus.on('combat:player_damaged', playerDamagedListener);

        // Damage boss to trigger phase 2 for more telegraphed patterns
        const state = combatManager.getCombatState('lobby1');
        state!.boss!.hp = Math.floor(state!.boss!.maxHp * 0.5); // Phase 2

        combatManager.startBossAttackLoop('lobby1');

        // Run enough cycles to get a telegraphed attack (Phase 2 has more telegraphs)
        let telegraphedAttack = false;
        for (let i = 0; i < 30; i++) {
          const damageCountBefore = playerDamagedListener.mock.calls.length;
          const telegraphCountBefore = telegraphListener.mock.calls.length;

          vi.advanceTimersByTime(3000);

          if (telegraphListener.mock.calls.length > telegraphCountBefore) {
            // Telegraph happened
            const damageCountAfter = playerDamagedListener.mock.calls.length;

            // Damage should NOT happen immediately
            expect(damageCountAfter).toBe(damageCountBefore);

            // Get the delay from telegraph
            const telegraph = telegraphListener.mock.calls[telegraphCountBefore][0];
            vi.advanceTimersByTime(telegraph.delayMs + 100);

            // Now damage should have occurred
            expect(playerDamagedListener.mock.calls.length).toBeGreaterThan(damageCountAfter);
            telegraphedAttack = true;
            break;
          }
        }

        // Should have found at least one telegraphed attack in 30 cycles at phase 2
        expect(telegraphedAttack).toBe(true);
      });

      it('should use boss-specific telegraph messages from patterns', () => {
        const telegraphListener = vi.fn();
        eventBus.on('combat:boss_telegraph', telegraphListener);

        // Damage boss to phase 2 for more telegraphed patterns
        const state = combatManager.getCombatState('lobby1');
        state!.boss!.hp = Math.floor(state!.boss!.maxHp * 0.5); // Phase 2

        combatManager.startBossAttackLoop('lobby1');

        // Run many attack cycles to collect telegraph messages
        for (let i = 0; i < 50; i++) {
          vi.advanceTimersByTime(6000);
        }

        const messages = telegraphListener.mock.calls.map(([payload]) => payload.message);

        // Should have at least one telegraph message in phase 2
        expect(messages.length).toBeGreaterThan(0);

        // Messages should be bug-hydra specific (from boss patterns)
        const hasHydraMessage = messages.some(m =>
          m.includes('Hydra') || m.includes('head') || m.includes('venom') ||
          m.includes('Toxic') || m.includes('Pestilence') || m.includes('Swarm')
        );
        expect(hasHydraMessage).toBe(true);
      });
    });

    describe('player leaves during the telegraph', () => {
      const DAMAGE = 10;
      const WARNING_MS = 1200;

      /** Drive one real performBossAttack cycle up to its telegraph, with fixed targets. */
      const telegraphAttackOn = (targetPlayerIds: string[]) => {
        const ai = (combatManager as any).bossAIs.get('lobby1');
        vi.spyOn(ai, 'selectNextAction')
          .mockReturnValueOnce({
            pattern: {
              baseDamage: DAMAGE,
              telegraphDurationMs: WARNING_MS,
              attackType: 'heavy',
              telegraphMessage: 'windup',
              visualEffect: 'flash',
            },
            targetPlayerIds,
          })
          .mockReturnValue(null);
        const telegraphs = vi.fn();
        eventBus.on('combat:boss_telegraph', telegraphs);
        eventBus.emit('estimation:vote_cast', {
          lobbyId: 'lobby1', playerId: 'warrior1', vote: 5, team: 'developers',
        });
        for (let i = 0; i < 600 && telegraphs.mock.calls.length === 0; i++) vi.advanceTimersByTime(100);
        // The attack must really be in flight, or the tests below prove nothing.
        expect(telegraphs).toHaveBeenCalledTimes(1);
      };
      const leave = (playerId: string) =>
        eventBus.emit('session:player_left', { lobbyId: 'lobby1', playerId });

      afterEach(() => combatManager.cleanupLobby('lobby1'));

      it('does not throw when the only target has left', () => {
        const damaged = vi.fn();
        eventBus.on('combat:player_damaged', damaged);
        telegraphAttackOn(['ranger1']);

        leave('ranger1');

        // An error thrown in a timer callback surfaces from advanceTimersByTime; in
        // production it is an uncaughtException, which exits the server.
        expect(() => vi.advanceTimersByTime(WARNING_MS)).not.toThrow();
        expect(damaged).not.toHaveBeenCalled();
      });

      it('still hits the remaining targets when one of several has left', () => {
        const damaged = vi.fn();
        eventBus.on('combat:player_damaged', damaged);
        telegraphAttackOn(['warrior1', 'ranger1', 'wizard1']);

        leave('ranger1');

        expect(() => vi.advanceTimersByTime(WARNING_MS - 1)).not.toThrow();
        expect(damaged).not.toHaveBeenCalled();
        expect(() => vi.advanceTimersByTime(1)).not.toThrow();
        expect(damaged.mock.calls.map(([p]) => [p.playerId, p.damage])).toEqual([
          ['warrior1', DAMAGE],
          ['wizard1', DAMAGE],
        ]);
      });
    });

    describe('landing (D-23)', () => {
      const DAMAGE = 10;
      /** Longer than the longest attack interval, so two warnings can be in the air at once. */
      const WARNING_MS = 20_000;

      const pattern = (telegraphDurationMs: number) => ({
        baseDamage: DAMAGE,
        telegraphDurationMs,
        attackType: 'heavy',
        telegraphMessage: 'windup',
        visualEffect: 'flash',
      });
      const mockAttacks = (telegraphDurationMs: number, targetPlayerIds: string[]) => {
        const ai = (combatManager as any).bossAIs.get('lobby1');
        return vi.spyOn(ai, 'selectNextAction')
          .mockReturnValue({ pattern: pattern(telegraphDurationMs), targetPlayerIds });
      };
      const landingTimers = (): Set<NodeJS.Timeout> =>
        (combatManager.getCombatState('lobby1')!.boss as any).landingTimers;

      /** Start the real loop and run it until two warned attacks are waiting to land. */
      const twoWarningsInTheAir = () => {
        mockAttacks(WARNING_MS, ['warrior1']);
        const telegraphs = vi.fn();
        eventBus.on('combat:boss_telegraph', telegraphs);
        combatManager.startBossAttackLoop('lobby1');
        for (let i = 0; i < 200 && telegraphs.mock.calls.length < 2; i++) vi.advanceTimersByTime(100);
        expect(telegraphs).toHaveBeenCalledTimes(2);
        expect(landingTimers().size).toBe(2);
      };

      afterEach(() => combatManager.cleanupLobby('lobby1'));

      it.each([
        ['warned', 1200],
        ['instant', 0],
      ])('lands a %s pattern through landPattern', (_kind, warningMs) => {
        const land = vi.spyOn(combatManager as any, 'landPattern');
        const damaged = vi.fn();
        eventBus.on('combat:player_damaged', damaged);
        mockAttacks(warningMs, ['warrior1', 'ranger1']).mockReturnValueOnce({
          pattern: pattern(warningMs),
          targetPlayerIds: ['warrior1', 'ranger1'],
        });

        (combatManager as any).performBossAttack('lobby1');
        vi.advanceTimersByTime(warningMs);

        expect(land).toHaveBeenCalledTimes(1);
        expect(damaged.mock.calls.map(([p]) => [p.playerId, p.damage])).toEqual([
          ['warrior1', DAMAGE],
          ['ranger1', DAMAGE],
        ]);
      });

      it('forgets a landing timer once it has fired', () => {
        twoWarningsInTheAir();
        const [first] = landingTimers();

        vi.advanceTimersToNextTimer();
        for (let i = 0; i < 300 && landingTimers().has(first); i++) vi.advanceTimersByTime(100);

        expect(landingTimers().has(first)).toBe(false);
      });

      it.each([
        ['stopAttackLoops', () => combatManager.stopAttackLoops('lobby1')],
        ['cleanupLobby', () => combatManager.cleanupLobby('lobby1')],
      ])('%s leaves no landing timer pending', (_name, stop) => {
        const damaged = vi.fn();
        eventBus.on('combat:player_damaged', damaged);
        twoWarningsInTheAir();
        const timers = landingTimers();
        // Two landings and the next attack.
        expect(vi.getTimerCount()).toBe(3);

        stop();

        expect(vi.getTimerCount()).toBe(0);
        expect(timers.size).toBe(0);
        vi.advanceTimersByTime(WARNING_MS);
        expect(damaged).not.toHaveBeenCalled();
      });

      it('lands on a downed target as before', () => {
        const state = combatManager.getCombatState('lobby1')!;
        const apply = vi.spyOn(combatManager, 'applyDamageToPlayer');
        mockAttacks(1200, ['ranger1']);

        (combatManager as any).performBossAttack('lobby1');
        state.players.get('ranger1')!.combatState = 'downed';
        state.players.get('ranger1')!.hp = 0;
        vi.advanceTimersByTime(1200);

        expect(apply).toHaveBeenCalledWith('lobby1', 'ranger1', DAMAGE);
      });
    });

    describe('Light Attack', () => {
      it('should execute boss attacks using BossAI patterns', () => {
        const telegraphListener = vi.fn();
        const playerDamagedListener = vi.fn();
        eventBus.on('combat:boss_telegraph', telegraphListener);
        eventBus.on('combat:player_damaged', playerDamagedListener);

        // Build threat
        combatManager.applyBasicDamageToBoss('lobby1', 'warrior1');

        combatManager.startBossAttackLoop('lobby1');

        // Run several attack cycles
        for (let i = 0; i < 10; i++) {
          vi.advanceTimersByTime(6000);
        }

        // Boss should have attacked at least once
        expect(playerDamagedListener.mock.calls.length).toBeGreaterThan(0);

        // Damage values should come from BossAI patterns
        const damages = playerDamagedListener.mock.calls.map(([payload]) => payload.damage);
        damages.forEach(damage => {
          expect(damage).toBeGreaterThan(0);
        });
      });
    });
  });

  describe('Player Health & Damage System', () => {
    beforeEach(() => {
      vi.useFakeTimers();

      const players = [
        { id: 'warrior1', team: 'developers' as TeamType },
        { id: 'ranger1', team: 'developers' as TeamType },
        { id: 'cleric1', team: 'qa' as TeamType },
      ];
      combatManager.initializeCombat('lobby1', players, 0);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    describe('applyDamageToPlayer', () => {
      it('should reduce player HP by damage amount', () => {
        const state = combatManager.getCombatState('lobby1');
        const playerBefore = state!.players.get('warrior1');
        expect(playerBefore!.hp).toBe(100);

        combatManager.applyDamageToPlayer('lobby1', 'warrior1', 25);

        const playerAfter = state!.players.get('warrior1');
        expect(playerAfter!.hp).toBe(75);
      });

      it('should cap HP at 0', () => {
        const state = combatManager.getCombatState('lobby1');
        const player = state!.players.get('warrior1');
        player!.hp = 10;

        combatManager.applyDamageToPlayer('lobby1', 'warrior1', 50);

        expect(player!.hp).toBe(0);
      });

      it('should emit combat:player_damaged event', () => {
        const damagedListener = vi.fn();
        eventBus.on('combat:player_damaged', damagedListener);

        combatManager.applyDamageToPlayer('lobby1', 'warrior1', 25);

        expect(damagedListener).toHaveBeenCalledWith({
          lobbyId: 'lobby1',
          playerId: 'warrior1',
          damage: 25,
          playerHealth: 75,
        });
      });

      it('should call downPlayer when HP reaches 0', () => {
        const downedListener = vi.fn();
        eventBus.on('combat:player_downed', downedListener);

        const state = combatManager.getCombatState('lobby1');
        const player = state!.players.get('warrior1');
        player!.hp = 25;

        combatManager.applyDamageToPlayer('lobby1', 'warrior1', 25);

        expect(player!.hp).toBe(0);
        expect(player!.combatState).toBe('downed');
        expect(downedListener).toHaveBeenCalled();
      });

      it('should throw CombatNotActiveError for non-existent lobby', () => {
        expect(() => {
          combatManager.applyDamageToPlayer('nonexistent', 'player1', 25);
        }).toThrow(CombatNotActiveError);
      });

      it('should throw PlayerNotInCombatError for non-existent player', () => {
        expect(() => {
          combatManager.applyDamageToPlayer('lobby1', 'nonexistent', 25);
        }).toThrow(PlayerNotInCombatError);
      });
    });

    describe('downPlayer', () => {
      it('should transition player to downed state', () => {
        const state = combatManager.getCombatState('lobby1');
        const player = state!.players.get('warrior1');

        combatManager.downPlayer('lobby1', 'warrior1');

        expect(player!.combatState).toBe('downed');
        expect(player!.isDowned).toBe(true);
        expect(player!.downedAt).toBeDefined();
      });

      it('should emit combat:player_downed with 10-second countdown', () => {
        const downedListener = vi.fn();
        eventBus.on('combat:player_downed', downedListener);

        combatManager.downPlayer('lobby1', 'warrior1');

        expect(downedListener).toHaveBeenCalledWith({
          lobbyId: 'lobby1',
          playerId: 'warrior1',
          countdownSeconds: 10,
        });
      });

      it('should start 10-second timer for permanent down', () => {
        const state = combatManager.getCombatState('lobby1');
        const player = state!.players.get('warrior1');

        combatManager.downPlayer('lobby1', 'warrior1');

        expect(player!.combatState).toBe('downed');

        // Advance timer
        vi.advanceTimersByTime(10000);

        // Should transition to ghost
        expect(player!.combatState).toBe('ghost');
      });

      it('should store timer handle for cleanup', () => {
        const state = combatManager.getCombatState('lobby1');
        const player = state!.players.get('warrior1');

        combatManager.downPlayer('lobby1', 'warrior1');

        expect(player!.downTimerHandle).toBeDefined();
      });
    });

    describe('permanentlyDownPlayer', () => {
      it('should transition player to ghost state', () => {
        const state = combatManager.getCombatState('lobby1');
        const player = state!.players.get('warrior1');
        player!.combatState = 'downed';

        combatManager.permanentlyDownPlayer('lobby1', 'warrior1');

        expect(player!.combatState).toBe('ghost');
      });

      it('should emit combat:player_permanently_downed event', () => {
        const permanentDownListener = vi.fn();
        eventBus.on('combat:player_permanently_downed', permanentDownListener);

        const state = combatManager.getCombatState('lobby1');
        const player = state!.players.get('warrior1');
        player!.combatState = 'downed';

        combatManager.permanentlyDownPlayer('lobby1', 'warrior1');

        expect(permanentDownListener).toHaveBeenCalledWith({
          lobbyId: 'lobby1',
          playerId: 'warrior1',
          message: expect.stringContaining('ghost'),
        });
      });

      it('should clear down timer handle', () => {
        const state = combatManager.getCombatState('lobby1');
        const player = state!.players.get('warrior1');

        // Set up downed state with timer
        combatManager.downPlayer('lobby1', 'warrior1');
        expect(player!.downTimerHandle).toBeDefined();

        // Manually trigger permanent down
        combatManager.permanentlyDownPlayer('lobby1', 'warrior1');

        // Timer handle should be cleared
        expect(player!.downTimerHandle).toBeUndefined();
      });
    });

    describe('playerHealTeammate', () => {
      it('should heal target by HEAL_AMOUNT (25 HP)', () => {
        const state = combatManager.getCombatState('lobby1');
        const target = state!.players.get('warrior1');
        target!.hp = 50;

        combatManager.playerHealTeammate('lobby1', 'cleric1', 'warrior1');

        expect(target!.hp).toBe(75);
      });

      it('should cap healing at maxHp', () => {
        const state = combatManager.getCombatState('lobby1');
        const target = state!.players.get('warrior1');
        target!.hp = 90;

        combatManager.playerHealTeammate('lobby1', 'cleric1', 'warrior1');

        expect(target!.hp).toBe(100); // Capped at maxHp
      });

      it('should emit combat:player_healed event', () => {
        const healedListener = vi.fn();
        eventBus.on('combat:player_healed', healedListener);

        const state = combatManager.getCombatState('lobby1');
        const target = state!.players.get('warrior1');
        target!.hp = 50;

        combatManager.playerHealTeammate('lobby1', 'cleric1', 'warrior1');

        expect(healedListener).toHaveBeenCalledWith({
          lobbyId: 'lobby1',
          playerId: 'warrior1',
          healerId: 'cleric1',
          healAmount: 25,
          newHealth: 75,
        });
      });

      it('should throw NotHealerClassError for non-healer class', () => {
        expect(() => {
          combatManager.playerHealTeammate('lobby1', 'warrior1', 'ranger1');
        }).toThrow(NotHealerClassError);
      });

      it('should allow cleric to heal', () => {
        const state = combatManager.getCombatState('lobby1');
        const target = state!.players.get('warrior1');
        target!.hp = 50;

        expect(() => {
          combatManager.playerHealTeammate('lobby1', 'cleric1', 'warrior1');
        }).not.toThrow();

        expect(target!.hp).toBe(75);
      });

      it('should allow paladin to heal', () => {
        // Add paladin to combat
        const state = combatManager.getCombatState('lobby1');
        state!.players.set('paladin1', {
          playerId: 'paladin1',
          hp: 100,
          maxHp: 100,
          isDowned: false,
          hasBeenRevived: false,
          combatState: 'fighting',
        });

        const target = state!.players.get('warrior1');
        target!.hp = 50;

        expect(() => {
          combatManager.playerHealTeammate('lobby1', 'paladin1', 'warrior1');
        }).not.toThrow();

        expect(target!.hp).toBe(75);
      });

      it('should throw PlayerNotInCombatError if healer is downed', () => {
        const state = combatManager.getCombatState('lobby1');
        const healer = state!.players.get('cleric1');
        healer!.combatState = 'downed';

        expect(() => {
          combatManager.playerHealTeammate('lobby1', 'cleric1', 'warrior1');
        }).toThrow(PlayerNotInCombatError);
      });

      it('should throw PlayerNotInCombatError if target is downed', () => {
        const state = combatManager.getCombatState('lobby1');
        const target = state!.players.get('warrior1');
        target!.combatState = 'downed';

        expect(() => {
          combatManager.playerHealTeammate('lobby1', 'cleric1', 'warrior1');
        }).toThrow(PlayerNotInCombatError);
      });

      it('should throw PlayerNotInCombatError if target is ghost', () => {
        const state = combatManager.getCombatState('lobby1');
        const target = state!.players.get('warrior1');
        target!.combatState = 'ghost';

        expect(() => {
          combatManager.playerHealTeammate('lobby1', 'cleric1', 'warrior1');
        }).toThrow(PlayerNotInCombatError);
      });

      it('should throw CombatNotActiveError for non-existent lobby', () => {
        expect(() => {
          combatManager.playerHealTeammate('nonexistent', 'cleric1', 'warrior1');
        }).toThrow(CombatNotActiveError);
      });

      it('should throw PlayerNotInCombatError for non-existent healer', () => {
        expect(() => {
          combatManager.playerHealTeammate('lobby1', 'nonexistent', 'warrior1');
        }).toThrow(PlayerNotInCombatError);
      });

      it('should throw PlayerNotInCombatError for non-existent target', () => {
        expect(() => {
          combatManager.playerHealTeammate('lobby1', 'cleric1', 'nonexistent');
        }).toThrow(PlayerNotInCombatError);
      });
    });

    describe('Timer Cleanup', () => {
      it('should clear down timers on cleanupLobby', () => {
        const state = combatManager.getCombatState('lobby1');

        // Down multiple players
        combatManager.downPlayer('lobby1', 'warrior1');
        combatManager.downPlayer('lobby1', 'ranger1');

        const warrior = state!.players.get('warrior1');
        const ranger = state!.players.get('ranger1');
        expect(warrior!.downTimerHandle).toBeDefined();
        expect(ranger!.downTimerHandle).toBeDefined();

        // Cleanup
        combatManager.cleanupLobby('lobby1');

        // Advance timers - should not trigger permanent down
        const permanentDownListener = vi.fn();
        eventBus.on('combat:player_permanently_downed', permanentDownListener);

        vi.advanceTimersByTime(15000);

        expect(permanentDownListener).not.toHaveBeenCalled();
      });
    });
  });

  describe('Revival System', () => {
    beforeEach(() => {
      vi.useFakeTimers();

      const players = [
        { id: 'warrior1', team: 'developers' as TeamType },
        { id: 'ranger1', team: 'developers' as TeamType },
        { id: 'cleric1', team: 'qa' as TeamType },
        { id: 'paladin1', team: 'qa' as TeamType },
      ];
      combatManager.initializeCombat('lobby1', players, 0);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    describe('startRevival', () => {
      it('should create revival session for healer reviving downed player', () => {
        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');
        warrior!.combatState = 'downed';
        warrior!.isDowned = true;

        const result = combatManager.startRevival('lobby1', 'cleric1', 'warrior1');

        expect(result).toBe(true);
      });

      it('should emit combat:revival_started event', () => {
        const revivalStartedListener = vi.fn();
        eventBus.on('combat:revival_started', revivalStartedListener);

        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');
        warrior!.combatState = 'downed';
        warrior!.isDowned = true;

        combatManager.startRevival('lobby1', 'cleric1', 'warrior1');

        expect(revivalStartedListener).toHaveBeenCalledWith({
          lobbyId: 'lobby1',
          reviverId: 'cleric1',
          targetId: 'warrior1',
          durationMs: 2500,
        });
      });

      it('should allow cleric to start revival', () => {
        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');
        warrior!.combatState = 'downed';

        expect(() => {
          combatManager.startRevival('lobby1', 'cleric1', 'warrior1');
        }).not.toThrow();
      });

      it('should allow paladin to start revival', () => {
        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');
        warrior!.combatState = 'downed';

        expect(() => {
          combatManager.startRevival('lobby1', 'paladin1', 'warrior1');
        }).not.toThrow();
      });

      it('should throw RevivalNotAllowedError for non-healer class', () => {
        const state = combatManager.getCombatState('lobby1');
        const ranger = state!.players.get('ranger1');
        ranger!.combatState = 'downed';

        expect(() => {
          combatManager.startRevival('lobby1', 'warrior1', 'ranger1');
        }).toThrow(RevivalNotAllowedError);
      });

      it('should return false if reviver is not fighting', () => {
        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');
        warrior!.combatState = 'downed';

        const cleric = state!.players.get('cleric1');
        cleric!.combatState = 'downed';

        const result = combatManager.startRevival('lobby1', 'cleric1', 'warrior1');

        expect(result).toBe(false);
      });

      it('should return false if target is not downed', () => {
        const result = combatManager.startRevival('lobby1', 'cleric1', 'warrior1');

        expect(result).toBe(false);
      });

      it('should return false if target has already been revived', () => {
        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');
        warrior!.combatState = 'downed';
        warrior!.hasBeenRevived = true;

        const result = combatManager.startRevival('lobby1', 'cleric1', 'warrior1');

        expect(result).toBe(false);
      });

      it('should return false if target is ghost (permanent down)', () => {
        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');
        warrior!.combatState = 'ghost';

        const result = combatManager.startRevival('lobby1', 'cleric1', 'warrior1');

        expect(result).toBe(false);
      });
    });

    describe('Revival Completion', () => {
      it('should complete revival after 2.5 seconds of channeling', () => {
        const revivalCompletedListener = vi.fn();
        eventBus.on('combat:player_revived', revivalCompletedListener);

        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');
        warrior!.hp = 0;
        warrior!.combatState = 'downed';
        warrior!.isDowned = true;

        combatManager.startRevival('lobby1', 'cleric1', 'warrior1');

        // Advance time to complete revival
        vi.advanceTimersByTime(2500);

        expect(revivalCompletedListener).toHaveBeenCalledWith({
          lobbyId: 'lobby1',
          playerId: 'warrior1',
          reviverId: 'cleric1',
          newHp: 50,
        });
      });

      it('should set target HP to 50% on revival', () => {
        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');
        warrior!.hp = 0;
        warrior!.combatState = 'downed';

        combatManager.startRevival('lobby1', 'cleric1', 'warrior1');

        vi.advanceTimersByTime(2500);

        expect(warrior!.hp).toBe(50); // 50% of 100 maxHp
      });

      it('should set target combatState to fighting on revival', () => {
        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');
        warrior!.combatState = 'downed';

        combatManager.startRevival('lobby1', 'cleric1', 'warrior1');

        vi.advanceTimersByTime(2500);

        expect(warrior!.combatState).toBe('fighting');
        expect(warrior!.isDowned).toBe(false);
      });

      it('should set hasBeenRevived to true after revival', () => {
        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');
        warrior!.combatState = 'downed';
        warrior!.hasBeenRevived = false;

        combatManager.startRevival('lobby1', 'cleric1', 'warrior1');

        vi.advanceTimersByTime(2500);

        expect(warrior!.hasBeenRevived).toBe(true);
      });

      it('should clear down timer when revival completes', () => {
        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');

        // Down the player (starts timer)
        combatManager.downPlayer('lobby1', 'warrior1');
        expect(warrior!.downTimerHandle).toBeDefined();

        // Start revival
        combatManager.startRevival('lobby1', 'cleric1', 'warrior1');

        // Complete revival
        vi.advanceTimersByTime(2500);

        // Down timer should be cleared
        expect(warrior!.downTimerHandle).toBeUndefined();
      });
    });

    describe('Revival Interruption', () => {
      it('should cancel revival when reviver takes damage', () => {
        const revivalCancelledListener = vi.fn();
        eventBus.on('combat:revival_cancelled', revivalCancelledListener);

        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');
        warrior!.combatState = 'downed';

        // Start revival
        combatManager.startRevival('lobby1', 'cleric1', 'warrior1');

        // Cleric takes damage
        combatManager.applyDamageToPlayer('lobby1', 'cleric1', 25);

        expect(revivalCancelledListener).toHaveBeenCalledWith({
          lobbyId: 'lobby1',
          reviverId: 'cleric1',
          targetId: 'warrior1',
          reason: 'took_damage',
        });
      });

      it('should not complete revival if cancelled by damage', () => {
        const revivalCompletedListener = vi.fn();
        eventBus.on('combat:player_revived', revivalCompletedListener);

        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');
        warrior!.combatState = 'downed';

        combatManager.startRevival('lobby1', 'cleric1', 'warrior1');

        // Interrupt with damage at 1 second
        vi.advanceTimersByTime(1000);
        combatManager.applyDamageToPlayer('lobby1', 'cleric1', 25);

        // Advance past completion time
        vi.advanceTimersByTime(2000);

        // Should NOT complete
        expect(revivalCompletedListener).not.toHaveBeenCalled();
        expect(warrior!.combatState).toBe('downed');
      });

      it('should cancel revival if target dies (permanent down)', () => {
        const revivalCancelledListener = vi.fn();
        eventBus.on('combat:revival_cancelled', revivalCancelledListener);

        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');
        warrior!.combatState = 'downed';

        combatManager.startRevival('lobby1', 'cleric1', 'warrior1');

        // Target becomes ghost
        combatManager.permanentlyDownPlayer('lobby1', 'warrior1');

        expect(revivalCancelledListener).toHaveBeenCalledWith({
          lobbyId: 'lobby1',
          reviverId: 'cleric1',
          targetId: 'warrior1',
          reason: 'permanent_down',
        });
      });

      it('should cancel revival if reviver gets downed', () => {
        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');
        warrior!.combatState = 'downed';

        combatManager.startRevival('lobby1', 'cleric1', 'warrior1');

        // Reviver gets downed (HP to 0)
        const cleric = state!.players.get('cleric1');
        cleric!.hp = 25;
        combatManager.applyDamageToPlayer('lobby1', 'cleric1', 25);

        // Tick the revival to check interruption
        vi.advanceTimersByTime(200);

        // Should not complete after full duration
        vi.advanceTimersByTime(3000);
        expect(warrior!.combatState).toBe('downed');
      });
    });

    describe('Revival Cleanup', () => {
      it('should clear all revival sessions on cleanupLobby', () => {
        const revivalCancelledListener = vi.fn();
        eventBus.on('combat:revival_cancelled', revivalCancelledListener);

        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');
        const ranger = state!.players.get('ranger1');
        warrior!.combatState = 'downed';
        ranger!.combatState = 'downed';

        // Start multiple revivals
        combatManager.startRevival('lobby1', 'cleric1', 'warrior1');
        combatManager.startRevival('lobby1', 'paladin1', 'ranger1');

        // Cleanup lobby
        combatManager.cleanupLobby('lobby1');

        // Advance time - should not complete
        vi.advanceTimersByTime(3000);

        // Players should still be in original state (lobby is deleted)
        const stateAfter = combatManager.getCombatState('lobby1');
        expect(stateAfter).toBeUndefined();
      });

      it('should clear interval handles on cleanup', () => {
        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');
        warrior!.combatState = 'downed';

        combatManager.startRevival('lobby1', 'cleric1', 'warrior1');

        // Cleanup should clear interval
        combatManager.cleanupLobby('lobby1');

        // No events should fire
        const revivalCompletedListener = vi.fn();
        eventBus.on('combat:player_revived', revivalCompletedListener);

        vi.advanceTimersByTime(5000);

        expect(revivalCompletedListener).not.toHaveBeenCalled();
      });
    });

    describe('Revival Edge Cases', () => {
      it('should not allow multiple revivals on same target', () => {
        // Add a bard for testing
        const state = combatManager.getCombatState('lobby1');
        state!.players.set('bard1', {
          playerId: 'bard1',
          hp: 100,
          maxHp: 100,
          isDowned: false,
          hasBeenRevived: false,
          combatState: 'fighting',
        });

        // Update mock to include bard
        getPlayerClass = vi.fn((lobbyId: string, playerId: string) => {
          if (playerId === 'bard1') return 'bard';
          if (playerId === 'cleric1') return 'cleric';
          if (playerId === 'paladin1') return 'paladin';
          if (playerId === 'warrior1') return 'warrior';
          return 'ranger';
        });

        combatManager = new CombatManager({ eventBus, getPlayerTeam, getPlayerClass });
        const players = [
          { id: 'warrior1', team: 'developers' as TeamType },
          { id: 'cleric1', team: 'qa' as TeamType },
          { id: 'bard1', team: 'qa' as TeamType },
        ];
        combatManager.initializeCombat('lobby1', players, 0);

        const newState = combatManager.getCombatState('lobby1');
        const warrior = newState!.players.get('warrior1');
        warrior!.combatState = 'downed';

        // First revival starts
        const result1 = combatManager.startRevival('lobby1', 'cleric1', 'warrior1');
        expect(result1).toBe(true);

        // Second revival should fail (already being revived)
        const result2 = combatManager.startRevival('lobby1', 'bard1', 'warrior1');
        expect(result2).toBe(false);
      });

      it('should handle reviver leaving lobby during revival', () => {
        const revivalCancelledListener = vi.fn();
        eventBus.on('combat:revival_cancelled', revivalCancelledListener);

        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');
        warrior!.combatState = 'downed';

        combatManager.startRevival('lobby1', 'cleric1', 'warrior1');

        // Simulate reviver leaving (remove from combat)
        state!.players.delete('cleric1');

        // Tick should detect missing reviver
        vi.advanceTimersByTime(200);

        // Should not complete
        vi.advanceTimersByTime(3000);
        expect(warrior!.combatState).toBe('downed');
      });
    });
  });

  describe('Cross-Domain Event Subscriptions', () => {
    beforeEach(() => {
      vi.useFakeTimers();

      const players = [
        { id: 'warrior1', team: 'developers' as TeamType },
        { id: 'ranger1', team: 'developers' as TeamType },
        { id: 'cleric1', team: 'qa' as TeamType },
      ];
      combatManager.initializeCombat('lobby1', players, 0);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    describe('estimation:vote_cast event', () => {
      it('should trigger battle entry when player votes', () => {
        const battleEntryListener = vi.fn();
        eventBus.on('combat:player_entered_battle', battleEntryListener);

        // Emit vote cast event
        eventBus.emit('estimation:vote_cast', {
          lobbyId: 'lobby1',
          playerId: 'warrior1',
          team: 'developers',
          vote: 5,
        });

        expect(battleEntryListener).toHaveBeenCalledWith({
          lobbyId: 'lobby1',
          playerId: 'warrior1',
          transitionDurationMs: 1500,
        });
      });

      it('should start boss attack loop on first vote', () => {
        const battleStartedListener = vi.fn();
        eventBus.on('combat:battle_started', battleStartedListener);

        // First vote
        eventBus.emit('estimation:vote_cast', {
          lobbyId: 'lobby1',
          playerId: 'warrior1',
          team: 'developers',
          vote: 5,
        });

        expect(battleStartedListener).toHaveBeenCalledWith({
          lobbyId: 'lobby1',
          bossId: expect.any(String),
        });

        const state = combatManager.getCombatState('lobby1');
        expect(state!.battleStartTime).toBeDefined();
        expect(state!.boss!.attackTimerHandle).toBeDefined();
      });

      it('should start modifier loop on first vote', () => {
        const modifierListener = vi.fn();
        eventBus.on('combat:modifier_updated', modifierListener);

        // First vote
        eventBus.emit('estimation:vote_cast', {
          lobbyId: 'lobby1',
          playerId: 'warrior1',
          team: 'developers',
          vote: 5,
        });

        const state = combatManager.getCombatState('lobby1');
        expect(state!.modifierIntervalHandle).toBeDefined();

        // Advance 10 seconds for first modifier increment
        vi.advanceTimersByTime(10000);

        expect(modifierListener).toHaveBeenCalledWith({
          lobbyId: 'lobby1',
          modifier: 1.1,
        });
      });

      it('should not start loops multiple times', () => {
        const battleStartedListener = vi.fn();
        eventBus.on('combat:battle_started', battleStartedListener);

        // First vote
        eventBus.emit('estimation:vote_cast', {
          lobbyId: 'lobby1',
          playerId: 'warrior1',
          team: 'developers',
          vote: 5,
        });

        // Second vote
        eventBus.emit('estimation:vote_cast', {
          lobbyId: 'lobby1',
          playerId: 'ranger1',
          team: 'developers',
          vote: 5,
        });

        // Should only emit once
        expect(battleStartedListener).toHaveBeenCalledTimes(1);
      });

      it('should ignore votes for non-existent combat', () => {
        const battleEntryListener = vi.fn();
        eventBus.on('combat:player_entered_battle', battleEntryListener);

        eventBus.emit('estimation:vote_cast', {
          lobbyId: 'nonexistent',
          playerId: 'warrior1',
          team: 'developers',
          vote: 5,
        });

        expect(battleEntryListener).not.toHaveBeenCalled();
      });

      it('should ignore votes from players not in combat', () => {
        const battleEntryListener = vi.fn();
        eventBus.on('combat:player_entered_battle', battleEntryListener);

        eventBus.emit('estimation:vote_cast', {
          lobbyId: 'lobby1',
          playerId: 'spectator1',
          team: 'spectators',
          vote: 5,
        });

        expect(battleEntryListener).not.toHaveBeenCalled();
      });
    });

    describe('session:player_left event', () => {
      it('should remove player from combat state', () => {
        const state = combatManager.getCombatState('lobby1');
        expect(state!.players.has('warrior1')).toBe(true);

        eventBus.emit('session:player_left', {
          lobbyId: 'lobby1',
          playerId: 'warrior1',
        });

        expect(state!.players.has('warrior1')).toBe(false);
      });

      it('should clear player down timer on leave', () => {
        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');

        // Down the player
        warrior!.combatState = 'downed';
        warrior!.hp = 0;
        combatManager.downPlayer('lobby1', 'warrior1');

        expect(warrior!.downTimerHandle).toBeDefined();

        // Player leaves
        eventBus.emit('session:player_left', {
          lobbyId: 'lobby1',
          playerId: 'warrior1',
        });

        // Timer should be cleared
        expect(state!.players.has('warrior1')).toBe(false);
      });

      it('should remove player from threat table', () => {
        const state = combatManager.getCombatState('lobby1');

        // Build threat
        combatManager.applyBasicDamageToBoss('lobby1', 'warrior1');
        expect(state!.boss!.threatTable.has('warrior1')).toBe(true);

        // Player leaves
        eventBus.emit('session:player_left', {
          lobbyId: 'lobby1',
          playerId: 'warrior1',
        });

        expect(state!.boss!.threatTable.has('warrior1')).toBe(false);
      });

      it('should cancel revival if reviver leaves', () => {
        const revivalCancelledListener = vi.fn();
        eventBus.on('combat:revival_cancelled', revivalCancelledListener);

        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');
        warrior!.combatState = 'downed';

        combatManager.startRevival('lobby1', 'cleric1', 'warrior1');

        // Reviver leaves
        eventBus.emit('session:player_left', {
          lobbyId: 'lobby1',
          playerId: 'cleric1',
        });

        expect(revivalCancelledListener).toHaveBeenCalledWith({
          lobbyId: 'lobby1',
          reviverId: 'cleric1',
          targetId: 'warrior1',
          reason: 'player_left',
        });
      });

      it('should cancel revival if target leaves', () => {
        const revivalCancelledListener = vi.fn();
        eventBus.on('combat:revival_cancelled', revivalCancelledListener);

        const state = combatManager.getCombatState('lobby1');
        const warrior = state!.players.get('warrior1');
        warrior!.combatState = 'downed';

        combatManager.startRevival('lobby1', 'cleric1', 'warrior1');

        // Target leaves
        eventBus.emit('session:player_left', {
          lobbyId: 'lobby1',
          playerId: 'warrior1',
        });

        expect(revivalCancelledListener).toHaveBeenCalledWith({
          lobbyId: 'lobby1',
          reviverId: 'cleric1',
          targetId: 'warrior1',
          reason: 'player_left',
        });
      });
    });

    describe('session:lobby_destroyed event', () => {
      it('should call cleanupLobby when lobby destroyed', () => {
        const cleanupListener = vi.fn();
        eventBus.on('combat:cleanup_complete', cleanupListener);

        const state = combatManager.getCombatState('lobby1');
        expect(state).not.toBeUndefined();

        eventBus.emit('session:lobby_destroyed', {
          lobbyId: 'lobby1',
        });

        expect(cleanupListener).toHaveBeenCalledWith({ lobbyId: 'lobby1' });
        expect(combatManager.getCombatState('lobby1')).toBeUndefined();
      });

      it('should clear all timers on lobby destroyed', () => {
        // Start combat loops
        eventBus.emit('estimation:vote_cast', {
          lobbyId: 'lobby1',
          playerId: 'warrior1',
          team: 'developers',
          vote: 5,
        });

        const state = combatManager.getCombatState('lobby1');
        expect(state!.boss!.attackTimerHandle).toBeDefined();
        expect(state!.modifierIntervalHandle).toBeDefined();

        // Destroy lobby
        eventBus.emit('session:lobby_destroyed', {
          lobbyId: 'lobby1',
        });

        // Verify state is cleaned up
        expect(combatManager.getCombatState('lobby1')).toBeUndefined();
      });
    });

    describe('Battle Modifier Loop', () => {
      it('should increment modifier every 10 seconds', () => {
        const modifierListener = vi.fn();
        eventBus.on('combat:modifier_updated', modifierListener);

        // Start combat
        eventBus.emit('estimation:vote_cast', {
          lobbyId: 'lobby1',
          playerId: 'warrior1',
          team: 'developers',
          vote: 5,
        });

        // First increment at 10s
        vi.advanceTimersByTime(10000);
        expect(modifierListener).toHaveBeenCalledTimes(1);
        expect(modifierListener.mock.calls[0][0].lobbyId).toBe('lobby1');
        expect(modifierListener.mock.calls[0][0].modifier).toBeCloseTo(1.1);

        // Second increment at 20s
        vi.advanceTimersByTime(10000);
        expect(modifierListener).toHaveBeenCalledTimes(2);
        expect(modifierListener.mock.calls[1][0].modifier).toBeCloseTo(1.2);

        // Third increment at 30s
        vi.advanceTimersByTime(10000);
        expect(modifierListener).toHaveBeenCalledTimes(3);
        expect(modifierListener.mock.calls[2][0].modifier).toBeCloseTo(1.3);
      });

      it('should stop modifier loop when boss defeated', () => {
        const modifierListener = vi.fn();
        eventBus.on('combat:modifier_updated', modifierListener);

        // Start combat
        eventBus.emit('estimation:vote_cast', {
          lobbyId: 'lobby1',
          playerId: 'warrior1',
          team: 'developers',
          vote: 5,
        });

        // Defeat boss
        const state = combatManager.getCombatState('lobby1');
        state!.boss!.hp = 0;

        // Try to increment - should not emit
        modifierListener.mockClear();
        vi.advanceTimersByTime(10000);

        expect(modifierListener).not.toHaveBeenCalled();
      });

      it('should clear modifier interval on cleanup', () => {
        const modifierListener = vi.fn();
        eventBus.on('combat:modifier_updated', modifierListener);

        // Start combat
        eventBus.emit('estimation:vote_cast', {
          lobbyId: 'lobby1',
          playerId: 'warrior1',
          team: 'developers',
          vote: 5,
        });

        // Cleanup lobby
        combatManager.cleanupLobby('lobby1');

        // Advance time - should not emit
        vi.advanceTimersByTime(20000);

        expect(modifierListener).not.toHaveBeenCalled();
      });
    });
  });

  // ---------------------------------------------------------------------------
  // Registry-driven parity tests (Plan 47-03)
  // ---------------------------------------------------------------------------

  describe('getClassBaseDamage registry parity (Plan 47-03)', () => {
    /**
     * All 11 AvatarClass values and their expected baseDamage from AVATAR_CLASSES.
     * These values must match the old switch in CombatManager exactly.
     */
    const CLASS_BASE_DAMAGES: Array<[AvatarClass, number]> = [
      ['warrior',     15],
      ['paladin',     15],
      ['oathbreaker', 15],
      ['ranger',      20],
      ['rogue',       20],
      ['monk',        20],
      ['sorcerer',    25],
      ['wizard',      25],
      ['cleric',      12],
      ['bard',        12],
      ['artificer',   18],
    ];

    it.each(CLASS_BASE_DAMAGES)(
      '%s base damage equals %i (registry parity)',
      (avatarClass, expectedDamage) => {
        // Configure mock to return the class under test
        getPlayerClass = vi.fn(() => avatarClass);
        combatManager = new CombatManager({ eventBus, getPlayerTeam, getPlayerClass });

        const players = [
          { id: 'testPlayer', team: 'developers' as TeamType },
          { id: 'dummy', team: 'developers' as TeamType },
        ];
        combatManager.initializeCombat('parityLobby', players, 0);

        const { damage } = combatManager.applyBasicDamageToBoss('parityLobby', 'testPlayer');
        // masteryMultiplier is 1.0 by default → damage should equal baseDamage exactly
        expect(damage).toBe(expectedDamage);
      }
    );
  });

  describe('HEALER_CLASSES derivation from registry (Plan 47-03)', () => {
    /**
     * Healer classes (role === 'healer' in AVATAR_CLASSES) should be allowed to
     * heal teammates; non-healers should throw NotHealerClassError.
     */
    const HEALER_CLASS_IDS: AvatarClass[] = ['cleric', 'paladin', 'bard'];
    const NON_HEALER_CLASS_IDS: AvatarClass[] = ['warrior', 'ranger', 'rogue', 'monk', 'sorcerer', 'wizard', 'oathbreaker', 'artificer'];

    it.each(HEALER_CLASS_IDS)(
      '%s (healer role) does NOT throw NotHealerClassError when healing',
      (healerClass) => {
        getPlayerClass = vi.fn((_, playerId: string) => {
          if (playerId === 'healerPlayer') return healerClass;
          return 'ranger';
        });
        combatManager = new CombatManager({ eventBus, getPlayerTeam, getPlayerClass });

        const players = [
          { id: 'healerPlayer', team: 'developers' as TeamType },
          { id: 'targetPlayer', team: 'developers' as TeamType },
        ];
        combatManager.initializeCombat('healerLobby', players, 0);

        // Reduce target HP so they can be healed
        const state = combatManager.getCombatState('healerLobby');
        const targetState = state!.players.get('targetPlayer');
        targetState!.hp = 50;

        // Should not throw NotHealerClassError (healer class allowed)
        expect(() => {
          combatManager.playerHealTeammate('healerLobby', 'healerPlayer', 'targetPlayer');
        }).not.toThrow(NotHealerClassError);
      }
    );

    it.each(NON_HEALER_CLASS_IDS)(
      '%s (non-healer role) throws NotHealerClassError when healing',
      (nonHealerClass) => {
        getPlayerClass = vi.fn((_, playerId: string) => {
          if (playerId === 'nonHealerPlayer') return nonHealerClass;
          return 'ranger';
        });
        combatManager = new CombatManager({ eventBus, getPlayerTeam, getPlayerClass });

        const players = [
          { id: 'nonHealerPlayer', team: 'developers' as TeamType },
          { id: 'targetPlayer', team: 'developers' as TeamType },
        ];
        combatManager.initializeCombat('nonHealerLobby', players, 0);

        expect(() => {
          combatManager.playerHealTeammate('nonHealerLobby', 'nonHealerPlayer', 'targetPlayer');
        }).toThrow(NotHealerClassError);
      }
    );
  });

  describe('Phase 54: crit (D-01/D-02)', () => {
    const players = [
      { id: 'ranger1', team: 'developers' as TeamType },
      { id: 'warrior1', team: 'developers' as TeamType },
    ];

    function make(chance: number | undefined, rng: () => number = () => 0) {
      const getCritChance = chance === undefined ? undefined : vi.fn(() => chance);
      const cm = new CombatManager({ eventBus, getPlayerTeam, getPlayerClass, rng, getCritChance });
      cm.initializeCombat('lobby1', players, 0);
      const damaged: Array<Record<string, unknown>> = [];
      eventBus.on('combat:boss_damaged', (p) => {
        damaged.push(p as unknown as Record<string, unknown>);
      });
      return { cm, getCritChance, damaged };
    }

    it('crit chance 100 doubles a basic hit and flags isCrit', () => {
      const { cm, damaged } = make(100);
      const hpBefore = cm.getCombatState('lobby1')!.boss!.hp;
      const result = cm.applyBasicDamageToBoss('lobby1', 'ranger1');
      expect(result.damage).toBe(40);
      expect(cm.getCombatState('lobby1')!.boss!.hp).toBe(hpBefore - 40);
      expect(damaged[0]).toMatchObject({ lobbyId: 'lobby1', playerId: 'ranger1', damage: 40, isCrit: true });
    });

    it('chance 0 never crits and omits isCrit', () => {
      const { cm, damaged } = make(0);
      expect(cm.applyBasicDamageToBoss('lobby1', 'ranger1').damage).toBe(20);
      expect(damaged[0]).not.toHaveProperty('isCrit');
    });

    it('absent dep never crits', () => {
      const { cm, damaged } = make(undefined);
      expect(cm.applyBasicDamageToBoss('lobby1', 'ranger1').damage).toBe(20);
      expect(damaged[0]).not.toHaveProperty('isCrit');
    });

    it('roll is rng*100 < chance', () => {
      const a = make(40, () => 0.39);
      expect(a.cm.applyBasicDamageToBoss('lobby1', 'ranger1').damage).toBe(40);
      const b = make(40, () => 0.4);
      expect(b.cm.applyBasicDamageToBoss('lobby1', 'ranger1').damage).toBe(20);
    });

    it('seeded distribution at 40% lands within 36-44%', () => {
      let a = 12345;
      const rng = () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const { cm } = make(40, rng);
      cm.getCombatState('lobby1')!.boss!.hp = 1e9;
      cm.getCombatState('lobby1')!.boss!.maxHp = 1e9;
      let crits = 0;
      for (let i = 0; i < 2000; i++) {
        if (cm.applyBasicDamageToBoss('lobby1', 'ranger1').damage === 40) crits++;
      }
      expect(crits / 2000).toBeGreaterThan(0.36);
      expect(crits / 2000).toBeLessThan(0.44);
    });

    it('ability damage crits only with canCrit', () => {
      const { cm, getCritChance, damaged } = make(100);
      cm.applyAbilityDamageToBoss('lobby1', 'ranger1', 90, { canCrit: true });
      expect(damaged[0]).toMatchObject({ damage: 180, isCrit: true });
      (getCritChance as ReturnType<typeof vi.fn>).mockClear();
      cm.applyAbilityDamageToBoss('lobby1', 'ranger1', 90);
      expect(damaged[1].damage).toBe(90);
      expect(damaged[1]).not.toHaveProperty('isCrit');
      expect(getCritChance).not.toHaveBeenCalled();
    });

    it('damage-boost bonus compounds from the crit and never crits itself', () => {
      const { cm, damaged } = make(100);
      let reentrant = false;
      eventBus.on('combat:boss_damaged', (p) => {
        if (reentrant) return;
        reentrant = true;
        cm.applyAbilityDamageToBoss('lobby1', 'ranger1', Math.floor((p as unknown as { damage: number }).damage * 0.5));
        reentrant = false;
      });
      cm.applyBasicDamageToBoss('lobby1', 'ranger1');
      expect(damaged).toHaveLength(2);
      const crits = damaged.filter((d) => d.isCrit === true);
      expect(crits).toHaveLength(1);
      expect(damaged.find((d) => d.isCrit !== true)!.damage).toBe(20);
    });

    it('a crit killing blow fires defeat once (basic and ability)', () => {
      const defeated = vi.fn();
      eventBus.on('combat:boss_defeated', defeated);
      const { cm } = make(100);
      cm.getCombatState('lobby1')!.boss!.hp = 30;
      cm.applyBasicDamageToBoss('lobby1', 'ranger1');
      expect(defeated).toHaveBeenCalledTimes(1);

      const m = make(100);
      m.cm.getCombatState('lobby1')!.boss!.hp = 100;
      m.cm.applyAbilityDamageToBoss('lobby1', 'ranger1', 60, { canCrit: true });
      expect(defeated).toHaveBeenCalledTimes(2);
    });
  });

  describe('Phase 54: attack slow (D-06)', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    function setup(slow: () => number, phase = 1) {
      const cm = new CombatManager({
        eventBus,
        getPlayerTeam,
        getPlayerClass,
        rng: () => 0.5,
        getAttackSlowPercent: slow,
      });
      cm.initializeCombat('lobby1', [{ id: 'ranger1', team: 'developers' as TeamType }], 0);
      cm.getCombatState('lobby1')!.boss!.currentPhase = phase as 1 | 2 | 3;
      const attack = vi
        .spyOn(cm as unknown as { performBossAttack: () => void }, 'performBossAttack')
        .mockImplementation(() => {});
      return { cm, attack };
    }
    const schedule = (cm: CombatManager) =>
      (cm as unknown as { scheduleNextAttack: (l: string) => void }).scheduleNextAttack('lobby1');

    it('slow 40 delays a phase-1 attack to exactly 7000ms', () => {
      const { cm, attack } = setup(() => 40);
      schedule(cm);
      vi.advanceTimersByTime(6999);
      expect(attack).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(attack).toHaveBeenCalledTimes(1);
    });

    it('slow 0 keeps 5000ms', () => {
      const { cm, attack } = setup(() => 0);
      schedule(cm);
      vi.advanceTimersByTime(4999);
      expect(attack).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(attack).toHaveBeenCalledTimes(1);
    });

    it.each([
      [2, 4200],
      [3, 2800],
    ])('phase %i slowed interval is %ims', (phase, ms) => {
      const { cm, attack } = setup(() => 40, phase);
      schedule(cm);
      vi.advanceTimersByTime(ms - 1);
      expect(attack).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(attack).toHaveBeenCalledTimes(1);
    });

    it('toggling slow off returns the next interval to base', () => {
      let slow = 40;
      const { cm, attack } = setup(() => slow);
      schedule(cm);
      vi.advanceTimersByTime(7000);
      expect(attack).toHaveBeenCalledTimes(1);
      slow = 0;
      schedule(cm);
      vi.advanceTimersByTime(5000);
      expect(attack).toHaveBeenCalledTimes(2);
    });
  });
});

describe('CombatManager — damageInterceptor seam (MAINT-02)', () => {
  const LOBBY = 'maint02-lobby';

  function setupFightingPlayer(
    cm: CombatManager,
    playerId: string,
    hp: number
  ) {
    const players = [{ id: playerId, team: 'developers' as TeamType }];
    cm.initializeCombat(LOBBY, players, 0);
    // Override HP to a known value for deterministic assertions
    const state = cm.getCombatState(LOBBY)!;
    state.players.get(playerId)!.hp = hp;
  }

  it('default (no interceptor) applies full damage — no combat:shield_absorbed emitted', () => {
    const bus = new ScopedEventBus();
    const cm = new CombatManager({ eventBus: bus });
    setupFightingPlayer(cm, 'player1', 100);

    const emitted: string[] = [];
    bus.on('combat:shield_absorbed', () => { emitted.push('shield_absorbed'); });

    cm.applyDamageToPlayer(LOBBY, 'player1', 30);

    expect(emitted).toHaveLength(0);
    expect(cm.getCombatState(LOBBY)!.players.get('player1')!.hp).toBe(70);
  });

  it('injected interceptor that partially absorbs — player takes (damage - 5)', () => {
    const bus = new ScopedEventBus();
    const cm = new CombatManager({
      eventBus: bus,
      damageInterceptor: (lobbyId, playerId, damage, applyFn) => {
        applyFn(lobbyId, playerId, damage - 5);
      },
    });
    setupFightingPlayer(cm, 'player2', 100);

    cm.applyDamageToPlayer(LOBBY, 'player2', 30);

    // Player should take 30 - 5 = 25 damage (hp 100 → 75)
    expect(cm.getCombatState(LOBBY)!.players.get('player2')!.hp).toBe(75);
  });

  it('injected interceptor that fully absorbs — player takes no damage when applyFn is not called', () => {
    const bus = new ScopedEventBus();
    const cm = new CombatManager({
      eventBus: bus,
      // Full absorption: do NOT call applyFn
      damageInterceptor: (_lobbyId, _playerId, _damage, _applyFn) => {
        // intentionally swallow all damage
      },
    });
    setupFightingPlayer(cm, 'player3', 100);

    cm.applyDamageToPlayer(LOBBY, 'player3', 30);

    // HP should be unchanged
    expect(cm.getCombatState(LOBBY)!.players.get('player3')!.hp).toBe(100);
  });
});

// MAINT-08: CombatManager self-managed revival — no-double-emit gate (Task 3)
describe('CombatManager — MAINT-08 revival routing (no external watchdogs)', () => {
  let eventBus: ScopedEventBus;
  let combatManager: CombatManager;

  beforeEach(() => {
    vi.useFakeTimers();

    eventBus = new ScopedEventBus();
    const getPlayerTeam = vi.fn((_lobbyId: string, playerId: string) => {
      if (playerId.startsWith('cleric')) return 'qa' as const;
      return 'developers' as const;
    });
    const getPlayerClass = vi.fn((_lobbyId: string, playerId: string) => {
      if (playerId === 'cleric1') return 'cleric' as const;
      if (playerId === 'warrior1') return 'warrior' as const;
      return 'ranger' as const;
    });

    combatManager = new CombatManager({ eventBus, getPlayerTeam, getPlayerClass });

    const players = [
      { id: 'warrior1', team: 'developers' as const },
      { id: 'cleric1', team: 'qa' as const },
    ];
    combatManager.initializeCombat('lobby1', players, 0);

    // Put warrior in downed state
    const state = combatManager.getCombatState('lobby1');
    const warrior = state!.players.get('warrior1');
    warrior!.combatState = 'downed';
    warrior!.isDowned = true;
    warrior!.hp = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('combat:player_revived fires EXACTLY ONCE (no double-emit with watchdogs absent)', () => {
    const revivedSpy = vi.fn();
    eventBus.on('combat:player_revived', revivedSpy);

    combatManager.startRevival('lobby1', 'cleric1', 'warrior1');

    // Advance past channelDurationMs (2500ms default)
    vi.advanceTimersByTime(3000);

    // Must fire exactly once — no double-emit from a removed watchdog
    expect(revivedSpy).toHaveBeenCalledTimes(1);
    expect(revivedSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        lobbyId: 'lobby1',
        playerId: 'warrior1',
        reviverId: 'cleric1',
      })
    );
  });

  it('cancelRevival clears session and emits combat:revival_cancelled exactly once', () => {
    const cancelledSpy = vi.fn();
    eventBus.on('combat:revival_cancelled', cancelledSpy);

    combatManager.startRevival('lobby1', 'cleric1', 'warrior1');
    combatManager.cancelRevival('cleric1', 'cancelled_by_reviver');

    expect(cancelledSpy).toHaveBeenCalledTimes(1);
    expect(cancelledSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        lobbyId: 'lobby1',
        reviverId: 'cleric1',
        reason: 'cancelled_by_reviver',
      })
    );
  });

  it('non-healer reviver path throws RevivalNotAllowedError (handler try/catch required)', () => {
    // warrior1 was set downed in beforeEach. Reset warrior1 to fighting so it
    // can be a reviver candidate — RevivalNotAllowedError fires on class check,
    // not on reviver-state check (which returns false for downed revisers).
    const state = combatManager.getCombatState('lobby1');
    const warrior = state!.players.get('warrior1');
    warrior!.combatState = 'fighting';
    warrior!.isDowned = false;
    warrior!.hp = 100;

    // Now down the cleric so warrior has a valid target
    const cleric = state!.players.get('cleric1');
    cleric!.combatState = 'downed';
    cleric!.isDowned = true;
    cleric!.hp = 0;

    // warrior1's class is 'warrior' (not a healer) — should throw
    expect(() => {
      combatManager.startRevival('lobby1', 'warrior1', 'cleric1');
    }).toThrow(RevivalNotAllowedError);
  });
});

// Phase 52 gap (UAT Tests 7 and 8): mastery tiers unlock ability slots
// ('class_ability_1' / 'class_ability_2'), but use_ability sends real ability
// ids, so no class ability could ever pass the unlock check.
describe('CombatManager.canUseClassAbility', () => {
  const makeManager = (unlocked: string[]) =>
    new CombatManager({
      eventBus: new ScopedEventBus(),
      getPlayerTeam: () => 'developers' as TeamType,
      getPlayerClass: () => 'bard' as AvatarClass,
      classMasteryManager: {
        getMasteryMultiplier: () => 1,
        getUnlockedAbilities: () => unlocked,
      },
    });

  it('lets an Expert use the first class ability by its id', () => {
    const manager = makeManager(['class_ability_1']);
    expect(manager.canUseClassAbility('lobby1', 'p1', 'bard_inspire')).toBe(true);
    expect(manager.canUseClassAbility('lobby1', 'p1', 'bard_ballad_of_heroes')).toBe(false);
  });

  it('lets a Master use both class abilities', () => {
    const manager = makeManager(['class_ability_1', 'class_ability_2']);
    expect(manager.canUseClassAbility('lobby1', 'p1', 'bard_inspire')).toBe(true);
    expect(manager.canUseClassAbility('lobby1', 'p1', 'bard_ballad_of_heroes')).toBe(true);
  });

  it('refuses a Novice, and ability ids from another class', () => {
    expect(makeManager([]).canUseClassAbility('lobby1', 'p1', 'bard_inspire')).toBe(false);
    expect(
      makeManager(['class_ability_1', 'class_ability_2']).canUseClassAbility('lobby1', 'p1', 'warrior_berserker_rage'),
    ).toBe(false);
  });
});

describe('CombatManager.stopAttackLoops', () => {
  let eventBus: ScopedEventBus;
  let combatManager: CombatManager;

  beforeEach(() => {
    eventBus = new ScopedEventBus();
    combatManager = new CombatManager({
      eventBus,
      getPlayerTeam: (_l: string, id: string) =>
        id.startsWith('qa') ? 'qa' : id.startsWith('spectator') ? 'spectators' : 'developers',
      getPlayerClass: () => 'ranger',
    });
  });

  describe('stopAttackLoops (D-21)', () => {
    const players = [
      { id: 'dev1', team: 'developers' as TeamType },
      { id: 'dev2', team: 'developers' as TeamType },
      { id: 'qa1', team: 'qa' as TeamType },
      { id: 'spectator1', team: 'spectators' as TeamType },
    ];
    let seen: string[];

    const track = (...names: string[]) => {
      for (const n of names) {
        eventBus.on(n as never, (() => { seen.push(n); }) as never);
      }
    };
    const castVote = (playerId = 'dev1') =>
      eventBus.emit('estimation:vote_cast', { lobbyId: 'lobby1', playerId, vote: 5, team: 'developers' });

    beforeEach(() => {
      vi.useFakeTimers();
      seen = [];
      combatManager.initializeCombat('lobby1', players, 0);
    });

    afterEach(() => {
      combatManager.cleanupLobby('lobby1');
      vi.useRealTimers();
    });

    it('logs the round length and the time since the first vote separately', () => {
      const info = vi.spyOn(gameLogger, 'info');
      vi.advanceTimersByTime(90_000); // nobody votes for 90 s
      castVote();
      vi.advanceTimersByTime(1_000);
      combatManager.stopAttackLoops('lobby1');
      const call = info.mock.calls.find((c) => c[1] === 'battle ended: boss hp fraction');
      expect(call).toBeDefined();
      expect(call![0]).toMatchObject({ roundMs: 91_000, sinceFirstVoteMs: 1_000 });
      info.mockRestore();
    });

    it('stops boss, modifier and minion loops (no damage, minion or modifier events)', () => {
      castVote();
      vi.advanceTimersByTime(4000);
      combatManager.stopAttackLoops('lobby1');
      track('combat:player_damaged', 'combat:minion_attack', 'combat:modifier_updated', 'combat:boss_telegraph');

      vi.advanceTimersByTime(60_000);

      expect(seen).toEqual([]);
    });

    it('does not land telegraphed damage already in flight', () => {
      const applySpy = vi.spyOn(combatManager, 'applyDamageToPlayer');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const ai = (combatManager as any).bossAIs.get('lobby1');
      vi.spyOn(ai, 'selectNextAction').mockReturnValue({
        pattern: {
          baseDamage: 10,
          telegraphDurationMs: 2000,
          attackType: 'heavy',
          telegraphMessage: 'windup',
          visualEffect: 'flash',
        },
        targetPlayerIds: ['dev1'],
      });
      let telegraphed = false;
      eventBus.on('combat:boss_telegraph', () => { telegraphed = true; });
      castVote();
      for (let i = 0; i < 600 && !telegraphed; i++) vi.advanceTimersByTime(100);
      expect(telegraphed).toBe(true);

      applySpy.mockClear();
      combatManager.stopAttackLoops('lobby1');
      vi.advanceTimersByTime(10_000);

      expect(applySpy).not.toHaveBeenCalled();
    });

    it('does not re-arm loops on a later vote_cast for the same combat state', () => {
      combatManager.stopAttackLoops('lobby1');
      track('combat:player_damaged', 'combat:minion_attack', 'combat:modifier_updated');

      castVote();
      castVote('dev2');
      vi.advanceTimersByTime(60_000);

      expect(seen).toEqual([]);
      expect(combatManager.getCombatState('lobby1')!.boss!.attackTimerHandle).toBeUndefined();
      expect(combatManager.getCombatState('lobby1')!.modifierIntervalHandle).toBeUndefined();
    });

    it('leaves the consensus countdown and team attack working', () => {
      castVote();
      combatManager.stopAttackLoops('lobby1');
      track('combat:countdown_started', 'combat:countdown_complete', 'combat:team_attack');
      const hpBefore = combatManager.getCombatState('lobby1')!.boss!.hp;

      eventBus.emit('estimation:full_consensus_reached', { lobbyId: 'lobby1', ticketId: 't1' });
      expect(seen).toContain('combat:countdown_started');

      vi.advanceTimersByTime(12_000);
      expect(seen).toContain('combat:countdown_complete');
      expect(seen).toContain('combat:team_attack');
      expect(combatManager.getCombatState('lobby1')!.boss!.hp).toBeLessThan(hpBefore);
    });

    it('emits nothing itself', () => {
      castVote();
      track('combat:battle_complete', 'combat:player_damaged', 'combat:boss_defeated');
      combatManager.stopAttackLoops('lobby1');
      expect(seen).toEqual([]);
    });

    it('re-initializing combat gives a fresh state where loops run again', () => {
      combatManager.stopAttackLoops('lobby1');
      combatManager.initializeCombat('lobby1', players, 1);
      expect(combatManager.getCombatState('lobby1')!.loopsStopped).toBeUndefined();

      track('combat:modifier_updated');
      castVote();
      vi.advanceTimersByTime(11_000);

      expect(seen).toContain('combat:modifier_updated');
    });

    it('is a no-op for an unknown lobby and idempotent', () => {
      expect(() => combatManager.stopAttackLoops('nope')).not.toThrow();
      combatManager.stopAttackLoops('lobby1');
      expect(() => combatManager.stopAttackLoops('lobby1')).not.toThrow();
    });
  });
  describe('Phase 54: injectable rng, hpMultiplier, ability defeat', () => {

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
    const eventBus = new ScopedEventBus();
    const getPlayerTeam = (): TeamType => 'developers';
    const getPlayerClass = (): AvatarClass => 'ranger';
    const duo = [
      { id: 'warrior1', team: 'developers' as TeamType },
      { id: 'ranger1', team: 'developers' as TeamType },
    ];

    it('rng 0.5 gives zero variance: next attack exactly BOSS_ATTACK_BASE_INTERVAL_MS later', () => {
      vi.useFakeTimers();
      try {
        const cm = new CombatManager({ eventBus, getPlayerTeam, getPlayerClass, rng: () => 0.5 });
        const attackSpy = vi.spyOn(cm as unknown as { performBossAttack: (l: string) => void }, 'performBossAttack');
        cm.initializeCombat('lobbyR', duo, 0);
        eventBus.emit('estimation:vote_cast', { lobbyId: 'lobbyR', playerId: 'warrior1', vote: 5, team: 'developers' });
        // First attack fires after the initial grace delay
        let guard = 0;
        while (attackSpy.mock.calls.length === 0 && guard++ < 100) vi.advanceTimersByTime(100);
        expect(attackSpy).toHaveBeenCalledTimes(1);
        // Zero variance: next attack exactly 5000ms after the first
        vi.advanceTimersByTime(4999);
        expect(attackSpy).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(1);
        expect(attackSpy).toHaveBeenCalledTimes(2);
        cm.stopAttackLoops('lobbyR');
      } finally {
        vi.useRealTimers();
      }
    });

    it('applies the per-boss hpMultiplier to maxHp (normalised to 5.8)', () => {
      const cm = new CombatManager({ eventBus, getPlayerTeam, getPlayerClass });
      cm.initializeCombat('lobbyH1', duo, 0);
      const baseHp = cm.getCombatState('lobbyH1')!.boss!.maxHp;
      expect(baseHp).toBe(defaultHp(2));

      const originals = Object.values(BOSS_BEHAVIORS).map(b => b.hpMultiplier);
      Object.values(BOSS_BEHAVIORS).forEach(b => { b.hpMultiplier = 2; });
      try {
        cm.initializeCombat('lobbyH2', duo, 0);
        expect(cm.getCombatState('lobbyH2')!.boss!.maxHp).toBe(defaultHp(2, 2));
      } finally {
        Object.values(BOSS_BEHAVIORS).forEach((b, i) => { b.hpMultiplier = originals[i]; });
      }
    });

    it('ability kill emits combat:boss_defeated exactly once and clears the attack timer', () => {
      vi.useFakeTimers();
      try {
        const cm = new CombatManager({ eventBus, getPlayerTeam, getPlayerClass });
        const defeated = vi.fn();
        eventBus.on('combat:boss_defeated', defeated);
        cm.initializeCombat('lobbyD', duo, 0);
        eventBus.emit('estimation:vote_cast', { lobbyId: 'lobbyD', playerId: 'warrior1', vote: 5, team: 'developers' });
        const boss = cm.getCombatState('lobbyD')!.boss!;
        expect(boss.attackTimerHandle).toBeDefined();

        cm.applyAbilityDamageToBoss('lobbyD', 'warrior1', boss.maxHp + 100);
        expect(boss.hp).toBe(0);
        expect(defeated).toHaveBeenCalledTimes(1);
        expect(defeated).toHaveBeenCalledWith({ lobbyId: 'lobbyD', bossId: boss.bossId });
        expect(boss.attackTimerHandle).toBeUndefined();

        cm.applyAbilityDamageToBoss('lobbyD', 'warrior1', 50);
        expect(defeated).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});

describe('CombatManager intro hold (Phase 59 D-15)', () => {
  const original = BOSS_BEHAVIORS['bug-hydra'];
  const LOBBY = 'hold-lobby';
  const PHASE_OUT = { periodMs: 15_000, warnMs: 2_000, durationMs: 3_000, message: 'Flicker' };
  /** How long after the fight's clock starts the boss first warns that it is leaving. */
  const FIRST_WARNING_MS = PHASE_OUT.periodMs - PHASE_OUT.warnMs - PHASE_OUT.durationMs;
  const FIRST_ATTACK_MS = 3000;
  const MINION_MS = 4000;
  const VOTE_AT = 1000;

  let eventBus: ScopedEventBus;
  let combat: CombatManager;
  let startedAt: number;
  let attacks: number[];
  let warnings: number[];
  let misses: string[];
  let minionActions: number[];

  beforeEach(() => {
    vi.useFakeTimers();
    BOSS_BEHAVIORS['bug-hydra'] = { ...original, phaseOut: PHASE_OUT };
    eventBus = new ScopedEventBus();
    combat = new CombatManager({
      eventBus,
      // Never attacks or heals the boss, so a minion's turn is only the debuff event.
      rng: () => 0.9,
      mechanics: {
        setPhasedOut: vi.fn(),
        clearPhasedOut: vi.fn(),
        applyLanding: vi.fn(),
        isSilenced: () => false,
        getDrainPercent: () => 0,
        clearDebuffs: vi.fn(),
      },
    });
    startedAt = Date.now();
    attacks = [];
    warnings = [];
    misses = [];
    minionActions = [];
    eventBus.on('combat:boss_telegraph', (e) => {
      if (e.kind === 'phase_out') warnings.push(Date.now() - startedAt);
    });
    eventBus.on('combat:attack_missed', (e) => {
      misses.push(e.playerId);
    });
    eventBus.on('combat:minion_attack', () => {
      minionActions.push(Date.now() - startedAt);
    });
    const real = (combat as any).performBossAttack.bind(combat);
    vi.spyOn(combat as any, 'performBossAttack').mockImplementation((id: unknown) => {
      attacks.push(Date.now() - startedAt);
      real(id);
    });
  });

  afterEach(() => {
    combat.cleanupLobby(LOBBY);
    BOSS_BEHAVIORS['bug-hydra'] = original;
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const init = (holdMs?: number) =>
    combat.initializeCombat(
      LOBBY,
      [{ id: 'd1', team: 'developers' }, { id: 's1', team: 'spectators' }],
      0,
      original.sprite,
      holdMs === undefined ? undefined : { holdMs },
    );
  const advanceTo = (ms: number) => vi.advanceTimersByTime(ms - (Date.now() - startedAt));
  const vote = () =>
    eventBus.emit('estimation:vote_cast', { lobbyId: LOBBY, playerId: 'd1', vote: 5, team: 'developers' });

  it('times the first attack and the first phase-out warning from the end of the hold', () => {
    init(BOSS_INTRO_MS);
    advanceTo(VOTE_AT);
    vote();
    expect(combat.getCombatState(LOBBY)!.battleStartTime).toBe(startedAt + VOTE_AT);
    expect(combat.isPhasedOut(LOBBY)).toBe(false);

    advanceTo(BOSS_INTRO_MS + FIRST_ATTACK_MS - 1);
    expect(attacks).toEqual([]);
    advanceTo(BOSS_INTRO_MS + FIRST_ATTACK_MS);
    expect(attacks).toEqual([BOSS_INTRO_MS + FIRST_ATTACK_MS]);

    advanceTo(BOSS_INTRO_MS + FIRST_WARNING_MS);
    expect(warnings).toEqual([BOSS_INTRO_MS + FIRST_WARNING_MS]);
  });

  it('keeps both as before without a hold', () => {
    init();
    advanceTo(VOTE_AT);
    vote();
    advanceTo(VOTE_AT + FIRST_WARNING_MS);
    expect(attacks[0]).toBe(VOTE_AT + FIRST_ATTACK_MS);
    expect(warnings).toEqual([VOTE_AT + FIRST_WARNING_MS]);
  });

  it('a first vote after the hold is timed from the vote', () => {
    init(BOSS_INTRO_MS);
    advanceTo(BOSS_INTRO_MS + VOTE_AT);
    vote();
    advanceTo(BOSS_INTRO_MS + VOTE_AT + FIRST_ATTACK_MS);
    expect(attacks).toEqual([BOSS_INTRO_MS + VOTE_AT + FIRST_ATTACK_MS]);
  });

  it('starts no boss attack and hurts nobody until the hold is over', () => {
    init(BOSS_INTRO_MS);
    expect(combat.isHeld(LOBBY)).toBe(true);
    expect(combat.canBossAttack(LOBBY)).toBe(false);
    expect(combat.applySpectatorAttack(LOBBY, 's1', 'd1', 5)).toBe(false);
    expect(misses).toEqual(['s1']);
    expect(combat.getCombatState(LOBBY)!.players.get('d1')!.hp).toBe(100);

    advanceTo(BOSS_INTRO_MS);
    expect(combat.isHeld(LOBBY)).toBe(false);
    expect(combat.canBossAttack(LOBBY)).toBe(true);
    expect(combat.applySpectatorAttack(LOBBY, 's1', 'd1', 5)).toBe(true);
  });

  it('gives minions their first turn a full interval after the hold', () => {
    init(BOSS_INTRO_MS);
    advanceTo(BOSS_INTRO_MS + MINION_MS - 1);
    expect(minionActions).toEqual([]);
    advanceTo(BOSS_INTRO_MS + MINION_MS);
    expect(minionActions).toEqual([BOSS_INTRO_MS + MINION_MS]);
  });
});
