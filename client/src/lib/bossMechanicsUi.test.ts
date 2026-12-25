import { describe, it, expect } from 'vitest';
import type { BossMechanicKind } from '@shared/bossTypes';
import { EFFECT_UI, WARNING_TEXT, type WarningContext } from './bossMechanicsUi';

function ctx(over: Partial<WarningContext> = {}): WarningContext {
  return {
    bossName: 'Meeting Lich',
    otherTargetNames: [],
    viewerIsTarget: false,
    everyoneTargeted: false,
    percent: 25,
    seconds: 5,
    ...over,
  };
}

const you = { viewerIsTarget: true };
const names = (...otherTargetNames: string[]) => ({ otherTargetNames });

/** One entry per row of the UI-SPEC "Warning content" table. */
const ROWS: Array<[string, BossMechanicKind, Partial<WarningContext>, [string, string, string]]> = [
  ['phase_out', 'phase_out', {}, ['About to phase out', 'Attacks will miss', 'About to phase out']],
  ['silence, you', 'silence', you, ['Silencing you', 'Abilities lock for 5s', 'Silencing you']],
  ['silence, one other', 'silence', names('Sam'), ['Silencing Sam', 'Abilities lock for 5s', 'Silencing Sam']],
  ['silence, you and another', 'silence', { ...you, ...names('Sam') }, ['Silencing you + 1', 'Abilities lock for 5s', 'Silencing you + 1']],
  ['silence, two others', 'silence', names('Sam', 'Alex'), ['Silencing 2 players', 'Abilities lock for 5s', 'Silencing 2 players']],
  ['drain, you', 'drain', { ...you, seconds: 6 }, ['Draining you', '25% less damage for 6s', 'Draining you']],
  ['drain, one other', 'drain', { ...names('Sam'), seconds: 6 }, ['Draining Sam', '25% less damage for 6s', 'Draining Sam']],
  ['drain, several', 'drain', { ...names('Sam', 'Alex', 'Jo'), seconds: 6 }, ['Draining 3 players', '25% less damage for 6s', 'Draining 3 players']],
  [
    'drain, all',
    'drain',
    { ...you, ...names('Sam', 'Alex'), everyoneTargeted: true, seconds: 6 },
    ['Draining everyone', '25% less damage for 6s', 'Draining everyone'],
  ],
];

describe('WARNING_TEXT', () => {
  it.each(ROWS)('%s', (_row, kind, over, [line1, line2, strip]) => {
    const text = WARNING_TEXT[kind](ctx(over));
    expect([text.line1, text.line2, text.strip]).toEqual([line1, line2, strip]);
  });

  it('cuts a 50-character name to 12 characters in the row and 10 in the strip', () => {
    const long = 'Bartholomew'.padEnd(50, 'x');
    for (const kind of ['silence', 'drain'] as const) {
      const verb = kind === 'silence' ? 'Silencing' : 'Draining';
      const text = WARNING_TEXT[kind](ctx(names(long)));
      expect(text.line1).toBe(`${verb} Bartholomewx…`);
      expect(text.strip).toBe(`${verb} Bartholome…`);
      expect(text.spoken).toContain(long);
    }
  });

  it('keeps every row line of every kind within 25 characters with 50-character names', () => {
    const long = 'n'.repeat(50);
    const groups: Array<Partial<WarningContext>> = [
      names(long),
      names(long, long),
      you,
      { ...you, ...names(long) },
      { ...you, ...names(long, long), everyoneTargeted: true },
      { ...names(...Array<string>(31).fill(long)) },
    ];
    for (const kind of Object.keys(WARNING_TEXT) as BossMechanicKind[]) {
      for (const group of groups) {
        const { line1, line2 } = WARNING_TEXT[kind](ctx({ ...group, percent: 99, seconds: 99 }));
        expect(line1.length).toBeLessThanOrEqual(25);
        expect(line2.length).toBeLessThanOrEqual(25);
      }
    }
  });

  it('takes seconds and percent from the context', () => {
    const text = WARNING_TEXT.drain(ctx({ ...you, percent: 30, seconds: 7 }));
    expect(text.line2).toBe('30% less damage for 7s');
    expect(text.spoken).toBe('Meeting Lich is draining you. 30% less damage for 7 seconds.');
    expect(WARNING_TEXT.silence(ctx({ ...you, seconds: 7 })).line2).toBe('Abilities lock for 7s');
  });

  it('speaks the four UI-SPEC sentences', () => {
    expect(WARNING_TEXT.phase_out(ctx({ bossName: 'Heisenbug' })).spoken).toBe(
      'Heisenbug is about to phase out. Attacks will miss.',
    );
    expect(WARNING_TEXT.silence(ctx(names('Sam'))).spoken).toBe(
      'Meeting Lich is silencing Sam. Abilities lock for 5 seconds.',
    );
    expect(WARNING_TEXT.silence(ctx({ ...you, ...names('Sam') })).spoken).toBe(
      'Meeting Lich is silencing you and Sam. Abilities lock for 5 seconds.',
    );
    expect(WARNING_TEXT.drain(ctx({ ...names('Sam'), seconds: 6 })).spoken).toBe(
      'Meeting Lich is draining Sam. 25% less damage for 6 seconds.',
    );
  });

  it('lists three or more spoken targets and says everyone when all are drained', () => {
    expect(WARNING_TEXT.silence(ctx({ ...you, ...names('Sam', 'Alex') })).spoken).toBe(
      'Meeting Lich is silencing you, Sam and Alex. Abilities lock for 5 seconds.',
    );
    expect(WARNING_TEXT.drain(ctx({ ...names('Sam', 'Alex'), everyoneTargeted: true })).spoken).toBe(
      'Meeting Lich is draining everyone. 25% less damage for 5 seconds.',
    );
  });

  it('returns a name with markup in it unchanged, as a plain string', () => {
    const text = WARNING_TEXT.silence(ctx(names('<b>x</b>')));
    expect(text.line1).toBe('Silencing <b>x</b>');
  });
});

describe('EFFECT_UI', () => {
  it('carries the UI-SPEC glyph, color, popup and words for each effect', () => {
    const { silenced, drained, phased_out } = EFFECT_UI;
    expect([silenced.glyph, silenced.color, silenced.popup]).toEqual(['🤐', '#ff6b6b', 'SILENCED']);
    expect([drained.glyph, drained.color, drained.popup]).toEqual(['💤', '#eab308', 'DRAINED']);
    expect([phased_out.glyph, phased_out.color, phased_out.popup]).toEqual(['👻', '#a5b4fc', null]);
    expect(silenced.label(4, 0)).toBe('Silenced, abilities locked, 4s left');
    expect(drained.label(3, 30)).toBe('Drained, 30% less damage, 3s left');
    expect(phased_out.label(2, 0)).toBe('Phased out, 2s left');
    expect(silenced.caption(4)).toBe('Silenced 4s');
    expect(phased_out.caption(2)).toBe('Phased out 2s');
  });
});
