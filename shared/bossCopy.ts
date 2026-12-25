/**
 * Every player-facing string about a particular boss (Phase 59 D-21, D-22).
 * A leaf module with no component imports.
 *
 * Don't reword these: the text is approved by the user. shared/bossCopy.test.ts
 * enforces the D-22 bans on whatever is added here.
 */

import type { BossType } from './bossTypes';

export const BOSS_NAMES: Record<BossType, string> = {
  'bug-hydra': 'Bug Hydra',
  'sprint-demon': 'Sprint Demon',
  'deadline-dragon': 'Deadline Dragon',
  'tech-debt-golem': 'Technical Debt Golem',
  'scope-creep-beast': 'Scope Creep Beast',
  'heisenbug': 'Heisenbug',
  'meeting-lich': 'Meeting Lich',
};

/** Intro card text; null means the boss has no card. */
export const BOSS_INTRO_TEXT: Record<BossType, string | null> = {
  'bug-hydra': null,
  'sprint-demon': null,
  'deadline-dragon': null,
  'tech-debt-golem': null,
  'scope-creep-beast': null,
  'heisenbug': "It stops happening whenever someone looks. Attacks miss while it's gone.",
  'meeting-lich': 'This meeting ended years ago and nobody left. Its silence locks your abilities for 5 seconds.',
};

export const BOSS_VICTORY_LINES: Record<BossType, readonly string[]> = {
  'bug-hydra': [
    'The last head was a duplicate ticket.',
    'Fixed. Nobody has checked what the fix broke.',
  ],
  'sprint-demon': [
    'The sprint ended. The leftovers moved to the next one.',
    'It burned for two weeks. The burndown chart never moved.',
  ],
  'deadline-dragon': [
    'Shipped with four minutes to spare.',
    'For the first time in recorded history, the date did not move.',
  ],
  'tech-debt-golem': [
    'Someone finally deleted the file called temp_final_2.',
    'The shortcut from three years ago is paid off.',
  ],
  'scope-creep-beast': [
    'One of you said no in a meeting. Songs will be written.',
    'The one small extra request got its own ticket.',
  ],
  'heisenbug': [
    'Closed: could not reproduce.',
    'It went away when we added logging.',
  ],
  'meeting-lich': [
    'The recurring invite has been deleted.',
    'A thousand years of Thursdays, returned to the people.',
  ],
};

/** The same ticket gets the same line for every player, reload and late joiner. */
export function pickVictoryLine(bossType: BossType, ticketId: string): string {
  let hash = 0;
  for (let i = 0; i < ticketId.length; i++) {
    hash = (hash * 31 + ticketId.charCodeAt(i)) >>> 0;
  }
  const lines = BOSS_VICTORY_LINES[bossType];
  return lines[hash % lines.length];
}
