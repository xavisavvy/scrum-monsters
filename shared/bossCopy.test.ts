import { describe, it, expect } from 'vitest';
import { BOSS_NAMES, BOSS_INTRO_TEXT, BOSS_VICTORY_LINES, pickVictoryLine } from './bossCopy';
import { BOSS_SPRITES, bossTypeFromSprite, type BossType } from './bossTypes';
import { MEETING_LICH_BEHAVIOR } from '../server/domains/boss-ai/boss-definitions/meetingLich';

const BOSS_TYPES = Object.keys(BOSS_SPRITES) as BossType[];

/** D-22 bans that a pattern can catch. */
const BANS: Array<[string, RegExp]> = [
  ['em or en dash', /[\u2013\u2014]/],
  ['exclamation mark', /!/],
  ['question mark', /\?/],
  ['emoji', /\p{Extended_Pictographic}/u],
  ['"not just"', /\bnot just\b/i],
  ['hype word', /\b(beware|unleash|lurk|prepare yourself|emerges from the shadows)/i],
];

const brokenBans = (text: string) => BANS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);

const sentenceCount = (text: string) => text.split(/[.]+(?:\s+|$)/).filter(Boolean).length;

describe('boss copy bans (D-22)', () => {
  it.each([
    'A \u2014 B.',
    'A \u2013 B.',
    'Run!',
    'Ready?',
    'Fixed \u{1F389}',
    'It is not just a bug.',
    'Beware the backlog.',
    'It lurks in the sprint.',
  ])('catches %s', (text) => {
    expect(brokenBans(text)).not.toEqual([]);
  });

  it.each(BOSS_TYPES)('%s passes them', (type) => {
    const texts = [BOSS_NAMES[type], BOSS_INTRO_TEXT[type] ?? '', ...BOSS_VICTORY_LINES[type]];
    for (const text of texts) {
      expect({ text, broken: brokenBans(text) }).toEqual({ text, broken: [] });
    }
  });

  it.each(BOSS_TYPES)('%s has 2 or 3 victory lines and at most two intro sentences', (type) => {
    expect(BOSS_VICTORY_LINES[type].length).toBeGreaterThanOrEqual(2);
    expect(BOSS_VICTORY_LINES[type].length).toBeLessThanOrEqual(3);
    expect(sentenceCount(BOSS_INTRO_TEXT[type] ?? '')).toBeLessThanOrEqual(2);
  });
});

describe('boss copy text (D-21)', () => {
  it('stores the lines of the first five bosses word for word', () => {
    expect(BOSS_VICTORY_LINES).toMatchObject({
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
    });
  });

  it('names the golem in full and gives the first five no intro card', () => {
    expect(BOSS_NAMES['tech-debt-golem']).toBe('Technical Debt Golem');
    expect(BOSS_INTRO_TEXT).toMatchObject({
      'bug-hydra': null,
      'sprint-demon': null,
      'deadline-dragon': null,
      'tech-debt-golem': null,
      'scope-creep-beast': null,
    });
  });
});

describe('the Meeting Lich intro card (D-22)', () => {
  // If this fails after a tuning change, the new text needs the user's approval.
  it('states the real silence length in seconds', () => {
    const lengths = new Set(
      MEETING_LICH_BEHAVIOR.patterns
        .flatMap((p) => p.onLand ?? [])
        .filter((e) => e.kind === 'silence')
        .map((e) => e.durationMs / 1000),
    );
    const stated = BOSS_INTRO_TEXT['meeting-lich']!.match(/(\d+) seconds/)?.[1];

    expect([...lengths]).toEqual([Number(stated)]);
  });
});

describe('bossTypeFromSprite', () => {
  it.each([
    ['bug-hydra.png', 'bug-hydra'],
    ['sprint-demon.png', 'sprint-demon'],
    ['deadline-dragon.png', 'deadline-dragon'],
    ['technical-debt-golem.png', 'tech-debt-golem'],
    ['scope-creep-beast.png', 'scope-creep-beast'],
  ])('maps %s to %s', (sprite, type) => {
    expect(bossTypeFromSprite(sprite)).toBe(type);
  });

  it.each(['unknown.png', '', undefined, '__proto__', 'constructor', 'toString'])(
    'returns null for %s',
    (sprite) => {
      expect(bossTypeFromSprite(sprite)).toBeNull();
    },
  );
});

describe('pickVictoryLine', () => {
  const ticketIds = Array.from({ length: 50 }, (_, i) => `ticket-${i}`);

  it.each(BOSS_TYPES)('%s: the same ticket always gets the same line', (type) => {
    for (const id of ticketIds) {
      expect(pickVictoryLine(type, id)).toBe(pickVictoryLine(type, id));
    }
  });

  it.each(BOSS_TYPES)('%s: different tickets reach every line', (type) => {
    const seen = new Set(ticketIds.map((id) => pickVictoryLine(type, id)));
    expect(seen).toEqual(new Set(BOSS_VICTORY_LINES[type]));
  });
});
