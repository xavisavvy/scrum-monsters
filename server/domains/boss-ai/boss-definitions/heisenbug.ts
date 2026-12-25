/**
 * Heisenbug Boss Behavior
 *
 * Theme: Vanishes on a fixed cycle (59 D-01 to D-05)
 * Scrum analog: The bug that stops happening when someone looks
 * Personality: Picks targets at random, never by threat (D-06)
 */

import type { BossBehavior, AttackPattern } from '../types';

const patterns: AttackPattern[] = [
  // Phase 1 patterns (100-67% HP)
  {
    id: 'heisenbug-works-on-my-machine',
    name: 'Works on My Machine',
    phases: [1],
    weight: 20,
    telegraphMessage: 'It runs fine over here.',
    telegraphDurationMs: 0,
    visualEffect: 'none',
    attackType: 'light',
    targetMode: 'random',
    baseDamage: 2,
  },
  {
    id: 'heisenbug-flaky-test',
    name: 'Flaky Test',
    phases: [1],
    weight: 15,
    telegraphMessage: 'Failed once. Passed when you checked.',
    telegraphDurationMs: 0,
    visualEffect: 'none',
    attackType: 'light',
    targetMode: 'multi',
    targetCount: 2,
    baseDamage: 2,
  },
  {
    id: 'heisenbug-stray-log-line',
    name: 'Stray Log Line',
    phases: [1],
    weight: 10,
    telegraphMessage: 'Something odd just showed up in the logs.',
    telegraphDurationMs: 1000,
    visualEffect: 'glow',
    attackType: 'heavy',
    targetMode: 'random',
    baseDamage: 3,
  },

  // Phase 2 patterns (66-34% HP)
  {
    id: 'heisenbug-off-by-one',
    name: 'Off by One',
    phases: [2],
    weight: 20,
    telegraphMessage: 'It counted one too far and found you.',
    telegraphDurationMs: 1200,
    visualEffect: 'charge',
    attackType: 'heavy',
    targetMode: 'random',
    baseDamage: 4,
  },
  {
    id: 'heisenbug-stale-cache',
    name: 'Stale Cache',
    phases: [2],
    weight: 15,
    telegraphMessage: "Everyone is looking at yesterday's page.",
    telegraphDurationMs: 1500,
    visualEffect: 'particles',
    attackType: 'aoe',
    targetMode: 'all',
    baseDamage: 2,
  },
  {
    id: 'heisenbug-race-condition',
    name: 'Race Condition',
    phases: [2],
    weight: 15,
    telegraphMessage: 'The clicks arrived in the wrong order.',
    telegraphDurationMs: 1200,
    visualEffect: 'shake',
    attackType: 'special',
    targetMode: 'multi',
    targetCount: 3,
    baseDamage: 4,
  },

  // Phase 3 patterns (33-0% HP)
  {
    id: 'heisenbug-only-in-production',
    name: 'Only in Production',
    phases: [3],
    weight: 25,
    telegraphMessage: 'Now it is happening to real users.',
    telegraphDurationMs: 2000,
    visualEffect: 'particles',
    attackType: 'aoe',
    targetMode: 'all',
    baseDamage: 5,
  },
  {
    id: 'heisenbug-memory-leak',
    name: 'Memory Leak',
    phases: [3],
    weight: 20,
    telegraphMessage: 'It has been getting slower since Tuesday.',
    telegraphDurationMs: 1500,
    visualEffect: 'glow',
    attackType: 'special',
    targetMode: 'random',
    baseDamage: 6,
  },
  {
    id: 'heisenbug-reopened-ticket',
    name: 'Reopened Ticket',
    phases: [3],
    weight: 15,
    telegraphMessage: 'The ticket you closed is open again.',
    telegraphDurationMs: 1000,
    visualEffect: 'shake',
    attackType: 'heavy',
    targetMode: 'multi',
    targetCount: 4,
    baseDamage: 4,
  },
];

export const HEISENBUG_BEHAVIOR: BossBehavior = {
  bossType: 'heisenbug',
  name: 'Heisenbug',
  sprite: 'heisenbug.png',
  description: 'A bug that stops when you watch it',
  hpMultiplier: 4.8,
  phaseOut: {
    periodMs: 15_000,
    warnMs: 2_000,
    durationMs: 3_000,
    message: 'Someone opened the debugger. It is leaving.',
  },
  unlockTicket: 3,
  // Hidden from players until its art and wording are approved.
  available: false,
  patterns,
  phaseTransitionMessages: {
    1: '',
    2: 'Now it happens on other machines too.',
    3: 'Nobody can say which change caused it.',
  },
};
