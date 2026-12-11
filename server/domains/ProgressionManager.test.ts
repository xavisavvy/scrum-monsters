/**
 * ProgressionManager Unit Tests
 *
 * Tests XP curve calculations and XP award logic using TDD approach.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { XPCurve, ProgressionManager } from './ProgressionManager';
import { ScopedEventBus } from '../events';

// =============================================================================
// XPCurve Tests
// =============================================================================

describe('XPCurve', () => {
  let curve: XPCurve;

  beforeEach(() => {
    // Phase 42 BAL-01: exponent tuned 1.5 → 1.8 (steepens late-level requirements).
    curve = new XPCurve({ baseXP: 100, exponent: 1.8 });
  });

  describe('calculateLevel', () => {
    it('returns level 1 for 0 XP', () => {
      expect(curve.calculateLevel(0)).toBe(1);
    });

    it('returns level 2 at exactly 100 XP', () => {
      expect(curve.calculateLevel(100)).toBe(2);
    });

    it('returns level 1 at 99 XP (just under threshold)', () => {
      expect(curve.calculateLevel(99)).toBe(1);
    });

    it('returns level 3 at 500 XP', () => {
      // Cumulative-to-L3 with exp=1.8 is 100 + 348 = 448; 500 lands in level 3.
      expect(curve.calculateLevel(500)).toBe(3);
    });

    it('handles high levels without overflow', () => {
      const level = curve.calculateLevel(1000000);
      expect(level).toBeGreaterThan(30);
      expect(level).toBeLessThan(100); // Sanity check
    });
  });

  describe('getLevelThreshold', () => {
    it('calculates correct threshold for level 2', () => {
      expect(curve.getLevelThreshold(2)).toBe(100);
    });

    it('calculates correct threshold for level 3', () => {
      // Level 3 threshold is 100 * 2^1.8 = 348.22..., floored to 348
      expect(curve.getLevelThreshold(3)).toBe(348);
    });

    it('calculates correct threshold for level 10', () => {
      // Level 10 threshold is floor(100 * 9^1.8) = 5219
      expect(curve.getLevelThreshold(10)).toBe(5219);
    });

    it('returns 0 for level 1', () => {
      expect(curve.getLevelThreshold(1)).toBe(0);
    });
  });

  describe('getTotalXPForLevel', () => {
    it('returns 0 for level 1', () => {
      expect(curve.getTotalXPForLevel(1)).toBe(0);
    });

    it('returns 100 for level 2', () => {
      expect(curve.getTotalXPForLevel(2)).toBe(100);
    });

    it('returns cumulative XP for level 3', () => {
      // 100 (level 2) + 348 (level 3) = 448
      expect(curve.getTotalXPForLevel(3)).toBe(448);
    });
  });

  describe('getProgressToNextLevel', () => {
    it('calculates progress at level 1 with 50 XP', () => {
      const progress = curve.getProgressToNextLevel(50);
      expect(progress.current).toBe(50);
      expect(progress.needed).toBe(100);
      expect(progress.percentage).toBe(50);
    });

    it('calculates progress at level 1 with 0 XP', () => {
      const progress = curve.getProgressToNextLevel(0);
      expect(progress.current).toBe(0);
      expect(progress.needed).toBe(100);
      expect(progress.percentage).toBe(0);
    });

    it('calculates progress at level boundary', () => {
      const progress = curve.getProgressToNextLevel(100);
      expect(progress.current).toBe(0);
      expect(progress.needed).toBe(348);
      expect(progress.percentage).toBe(0);
    });

    it('calculates progress mid-level 2', () => {
      const progress = curve.getProgressToNextLevel(200); // 100 XP into level 2
      expect(progress.current).toBe(100);
      expect(progress.needed).toBe(348);
      expect(progress.percentage).toBe(28); // 100/348 = 28.7%, floored to 28
    });
  });
});

// =============================================================================
// ProgressionManager Tests
// =============================================================================

describe('ProgressionManager', () => {
  let manager: ProgressionManager;
  let eventBus: ScopedEventBus;
  let emittedEvents: Record<string, any[]>;

  beforeEach(() => {
    eventBus = new ScopedEventBus();
    emittedEvents = {};

    // Spy on event emissions
    const originalEmit = eventBus.emit.bind(eventBus);
    eventBus.emit = ((event: any, payload: any) => {
      if (!emittedEvents[event]) {
        emittedEvents[event] = [];
      }
      emittedEvents[event].push(payload);
      return originalEmit(event, payload);
    }) as typeof eventBus.emit;

    manager = new ProgressionManager({
      eventBus,
      getVoters: () => [], // Mock: no voters by default
      storage: undefined, // No storage in unit tests
      getUserId: undefined, // No user mapping in unit tests
    });
  });

  describe('combo damage', () => {
    it('awards no XP for combo damage credited to a combo: source', () => {
      eventBus.emit('combat:boss_damaged', {
        lobbyId: 'lobby1',
        playerId: 'combo:consensus_ultimate',
        damage: 750,
        bossHealth: 250,
      });

      expect(emittedEvents['progression:xp_awarded'] ?? []).toHaveLength(0);
    });
  });

  describe('consensus bonus', () => {
    it('awards consensus XP to the payload voterIds over getVoters (live reveal path)', () => {
      eventBus.emit('estimation:full_consensus_reached', {
        lobbyId: 'lobby1',
        ticketId: 'ticket1',
        voterIds: ['player1', 'player2'],
      });

      const awarded = (emittedEvents['progression:xp_awarded'] || []) as Array<{ playerId: string; source: string }>;
      expect(awarded.filter(e => e.source === 'consensus').map(e => e.playerId)).toEqual(['player1', 'player2']);
    });
  });

  describe('awardXP', () => {
    it('awards XP and emits xp_awarded event', () => {
      manager.awardXP('lobby1', 'player1', 10, 'vote');

      expect(emittedEvents['progression:xp_awarded']).toBeDefined();
      expect(emittedEvents['progression:xp_awarded'].length).toBe(1);
      expect(emittedEvents['progression:xp_awarded'][0].amount).toBe(10);
      expect(emittedEvents['progression:xp_awarded'][0].source).toBe('vote');
      expect(emittedEvents['progression:xp_awarded'][0].newTotal).toBe(10);
    });

    it('emits level_up when crossing threshold', () => {
      // Initialize player just under level 2
      manager.initializePlayer('lobby1', 'player1', 95);
      emittedEvents = {}; // Clear initialization events

      // Award XP that crosses threshold
      manager.awardXP('lobby1', 'player1', 10, 'vote');

      expect(emittedEvents['progression:level_up']).toBeDefined();
      expect(emittedEvents['progression:level_up'][0].oldLevel).toBe(1);
      expect(emittedEvents['progression:level_up'][0].newLevel).toBe(2);
    });

    it('does not emit level_up when staying same level', () => {
      manager.awardXP('lobby1', 'player1', 5, 'vote');

      expect(emittedEvents['progression:level_up']).toBeUndefined();
    });

    it('calculates damage XP based on damage amount', () => {
      manager.awardXP('lobby1', 'player1', 10, 'boss_damage');

      // Phase 42 BAL-01: boss_damage rate 2 → 1, so 10 damage * 1 XP/damage = 10 XP
      expect(emittedEvents['progression:xp_awarded'][0].amount).toBe(10);
      expect(emittedEvents['progression:xp_awarded'][0].newTotal).toBe(10);
    });

    it('awards fixed XP for vote action', () => {
      manager.awardXP('lobby1', 'player1', 1, 'vote');

      // Vote always awards 10 XP regardless of input amount
      expect(emittedEvents['progression:xp_awarded'][0].amount).toBe(10);
    });

    it('awards fixed XP for consensus action', () => {
      manager.awardXP('lobby1', 'player1', 1, 'consensus');

      // Consensus always awards 50 XP
      expect(emittedEvents['progression:xp_awarded'][0].amount).toBe(50);
    });

    it('awards fixed XP for revival action', () => {
      manager.awardXP('lobby1', 'player1', 1, 'revival');

      // Revival awards 30 XP base
      expect(emittedEvents['progression:xp_awarded'][0].amount).toBe(30);
    });

    it('accumulates XP correctly over multiple awards', () => {
      manager.awardXP('lobby1', 'player1', 10, 'vote'); // 10 XP
      manager.awardXP('lobby1', 'player1', 5, 'boss_damage'); // 5 XP (5*1, Phase 42 rate)
      manager.awardXP('lobby1', 'player1', 1, 'consensus'); // 50 XP

      expect(emittedEvents['progression:xp_awarded'][2].newTotal).toBe(65);
    });

    it('emits multiple level_up events when skipping levels', () => {
      // Phase 42 BAL-01: boss_damage rate is 1, so 1500 dmg → 1500 XP.
      // Cumulative thresholds (exp=1.8): L2=100, L3=448, L4=1170, L5=2382 → 1500 XP lands in L4.
      // That crosses L1→L2→L3→L4, so >1 level_up still holds.
      manager.awardXP('lobby1', 'player1', 1500, 'boss_damage');

      // Should trigger multiple level-ups
      expect(emittedEvents['progression:level_up']).toBeDefined();
      expect(emittedEvents['progression:level_up'].length).toBeGreaterThan(1);
    });
  });

  describe('getPlayerXP', () => {
    it('returns 0 for uninitialized player', () => {
      expect(manager.getPlayerXP('lobby1', 'player1')).toBe(0);
    });

    it('returns correct XP after awards', () => {
      manager.awardXP('lobby1', 'player1', 10, 'vote');
      expect(manager.getPlayerXP('lobby1', 'player1')).toBe(10);
    });

    it('returns initialized XP', () => {
      manager.initializePlayer('lobby1', 'player1', 250);
      expect(manager.getPlayerXP('lobby1', 'player1')).toBe(250);
    });
  });

  describe('getPlayerLevel', () => {
    it('returns 1 for uninitialized player', () => {
      expect(manager.getPlayerLevel('lobby1', 'player1')).toBe(1);
    });

    it('returns correct level after XP awards', () => {
      // Phase 42 BAL-01: boss_damage rate=1 → 100 dmg → 100 XP → exactly L2 threshold.
      manager.awardXP('lobby1', 'player1', 100, 'boss_damage');
      expect(manager.getPlayerLevel('lobby1', 'player1')).toBe(2);
    });

    it('returns correct level for initialized player', () => {
      // Cumulative-to-L3 with exp=1.8 is 448; 500 lands in L3.
      manager.initializePlayer('lobby1', 'player1', 500);
      expect(manager.getPlayerLevel('lobby1', 'player1')).toBe(3);
    });
  });

  describe('initializePlayer', () => {
    it('sets initial XP correctly', () => {
      manager.initializePlayer('lobby1', 'player1', 150);
      expect(manager.getPlayerXP('lobby1', 'player1')).toBe(150);
    });

    it('does not emit events', () => {
      manager.initializePlayer('lobby1', 'player1', 150);
      expect(emittedEvents['progression:xp_awarded']).toBeUndefined();
      expect(emittedEvents['progression:level_up']).toBeUndefined();
    });
  });

  describe('cleanupLobby', () => {
    it('removes lobby from tracking', () => {
      manager.awardXP('lobby1', 'player1', 10, 'vote');
      manager.cleanupLobby('lobby1');

      // After cleanup, player should be back to 0 XP
      expect(manager.getPlayerXP('lobby1', 'player1')).toBe(0);
    });

    it('handles cleanup of non-existent lobby', () => {
      expect(() => manager.cleanupLobby('nonexistent')).not.toThrow();
    });
  });

  describe('multi-lobby isolation', () => {
    it('tracks XP separately per lobby', () => {
      manager.awardXP('lobby1', 'player1', 10, 'vote');
      manager.awardXP('lobby2', 'player1', 20, 'boss_damage');

      expect(manager.getPlayerXP('lobby1', 'player1')).toBe(10);
      // Phase 42 BAL-01: boss_damage rate=1 → 20 dmg → 20 XP.
      expect(manager.getPlayerXP('lobby2', 'player1')).toBe(20);
    });

    it('cleanup only affects specific lobby', () => {
      manager.awardXP('lobby1', 'player1', 10, 'vote');
      manager.awardXP('lobby2', 'player1', 10, 'vote');

      manager.cleanupLobby('lobby1');

      expect(manager.getPlayerXP('lobby1', 'player1')).toBe(0);
      expect(manager.getPlayerXP('lobby2', 'player1')).toBe(10);
    });
  });
});
