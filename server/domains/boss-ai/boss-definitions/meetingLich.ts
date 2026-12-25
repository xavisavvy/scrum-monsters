/**
 * Meeting Lich Boss Behavior
 *
 * Theme: Silences and drains the team (59 D-07 to D-10)
 * Scrum analog: The meeting that never ends
 * Personality: Mixes threat, random and whole-team targeting (D-11)
 */

import type { BossBehavior, AttackPattern, LandingEffect } from '../types';

/** The intro card states this length, so changing it needs new wording (D-22). */
const SILENCE: LandingEffect = { kind: 'silence', durationMs: 5_000 };
const DRAIN: LandingEffect = { kind: 'drain', percent: 25, durationMs: 6_000 };
const DEBUFF_WARN_MS = 2_000;

const patterns: AttackPattern[] = [
  // Phase 1 patterns (100-67% HP)
  {
    id: 'meeting-lich-quick-sync',
    name: 'Quick Sync',
    phases: [1],
    weight: 20,
    telegraphMessage: 'This will only take a minute.',
    telegraphDurationMs: 0,
    visualEffect: 'none',
    attackType: 'light',
    targetMode: 'random',
    baseDamage: 2,
  },
  {
    id: 'meeting-lich-action-item',
    name: 'Action Item',
    phases: [1],
    weight: 15,
    telegraphMessage: 'Someone is getting an action item.',
    telegraphDurationMs: 1000,
    visualEffect: 'glow',
    attackType: 'heavy',
    targetMode: 'highest_threat',
    baseDamage: 3,
  },
  {
    id: 'meeting-lich-youre-on-mute',
    name: "You're on Mute",
    phases: [1],
    weight: 10,
    telegraphMessage: 'Someone is about to be muted.',
    telegraphDurationMs: DEBUFF_WARN_MS,
    visualEffect: 'glow',
    attackType: 'special',
    targetMode: 'random',
    baseDamage: 0,
    onLand: [SILENCE],
  },
  {
    id: 'meeting-lich-status-update',
    name: 'Status Update',
    phases: [1],
    weight: 10,
    telegraphMessage: 'Two of you are about to hear a status update.',
    telegraphDurationMs: DEBUFF_WARN_MS,
    visualEffect: 'particles',
    attackType: 'special',
    targetMode: 'multi',
    targetCount: 2,
    baseDamage: 0,
    onLand: [DRAIN],
  },

  // Phase 2 patterns (66-34% HP)
  {
    id: 'meeting-lich-parking-lot',
    name: 'Parking Lot',
    phases: [2],
    weight: 20,
    telegraphMessage: 'Your point is going in the parking lot.',
    telegraphDurationMs: 1200,
    visualEffect: 'charge',
    attackType: 'heavy',
    targetMode: 'random',
    baseDamage: 4,
  },
  {
    id: 'meeting-lich-around-the-room',
    name: 'Around the Room',
    phases: [2],
    weight: 15,
    telegraphMessage: 'Everyone has to say something.',
    telegraphDurationMs: 1500,
    visualEffect: 'particles',
    attackType: 'aoe',
    targetMode: 'all',
    baseDamage: 2,
  },
  {
    id: 'meeting-lich-talked-over',
    name: 'Talked Over',
    phases: [2],
    weight: 10,
    telegraphMessage: 'Someone else started speaking.',
    telegraphDurationMs: DEBUFF_WARN_MS,
    visualEffect: 'glow',
    attackType: 'special',
    targetMode: 'random',
    baseDamage: 0,
    onLand: [SILENCE],
  },
  {
    id: 'meeting-lich-next-slide',
    name: 'Next Slide',
    phases: [2],
    weight: 10,
    telegraphMessage: 'There are forty slides to go.',
    telegraphDurationMs: DEBUFF_WARN_MS,
    visualEffect: 'particles',
    attackType: 'special',
    targetMode: 'multi',
    targetCount: 2,
    baseDamage: 0,
    onLand: [DRAIN],
  },

  // Phase 3 patterns (33-0% HP)
  {
    id: 'meeting-lich-running-over',
    name: 'Running Over',
    phases: [3],
    weight: 25,
    telegraphMessage: 'The next meeting is waiting at the door.',
    telegraphDurationMs: 2000,
    visualEffect: 'shake',
    attackType: 'aoe',
    targetMode: 'all',
    baseDamage: 5,
  },
  {
    id: 'meeting-lich-one-more-thing',
    name: 'One More Thing',
    phases: [3],
    weight: 20,
    telegraphMessage: 'It has one more thing for you.',
    telegraphDurationMs: 1500,
    visualEffect: 'charge',
    attackType: 'heavy',
    targetMode: 'highest_threat',
    baseDamage: 6,
  },
  {
    id: 'meeting-lich-take-it-offline',
    name: 'Take It Offline',
    phases: [3],
    weight: 10,
    telegraphMessage: 'Two of you can discuss that later.',
    telegraphDurationMs: DEBUFF_WARN_MS,
    visualEffect: 'glow',
    attackType: 'special',
    targetMode: 'multi',
    targetCount: 2,
    baseDamage: 0,
    onLand: [SILENCE],
  },
  {
    id: 'meeting-lich-follow-up',
    name: 'Follow-up Meeting',
    phases: [3],
    weight: 10,
    telegraphMessage: 'A follow-up is being booked for everyone.',
    telegraphDurationMs: DEBUFF_WARN_MS,
    visualEffect: 'particles',
    attackType: 'special',
    targetMode: 'all',
    baseDamage: 0,
    onLand: [DRAIN],
  },
];

export const MEETING_LICH_BEHAVIOR: BossBehavior = {
  bossType: 'meeting-lich',
  name: 'Meeting Lich',
  sprite: 'meeting-lich.png',
  description: "The 10 o'clock that is still going",
  hpMultiplier: 5.55,
  unlockTicket: 3,
  // Hidden from players until its art and wording are approved.
  available: false,
  patterns,
  phaseTransitionMessages: {
    1: '',
    2: 'The meeting has been extended by an hour.',
    3: 'It is dark outside and there is a new agenda item.',
  },
};
