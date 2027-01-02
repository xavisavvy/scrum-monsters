import { createElement } from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AvatarClass } from '@shared/gameEvents';
import { THROWABLE_IDS } from '@shared/throwableTypes';
import { SpriteCell } from './SpriteCell';
import { CLASS_MOVES, SPECIAL_MOVES, resolveClassMove } from './classMoves';
import { EFFECT_ART } from './throwArt';

// The UI-SPEC Surface 5 table: [row, col, faces, effect, fate].
const CLASSES: Array<[AvatarClass, number, number, string, string, string]> = [
  ['warrior', 3, 2, 'right', 'shield', 'bounce'],
  ['paladin', 2, 3, 'right', 'holyShield', 'bounce'],
  ['oathbreaker', 3, 1, 'front', 'darkFlame', 'burn'],
  ['cleric', 2, 3, 'left', 'lightRays', 'light'],
  ['bard', 3, 3, 'left', 'notes', 'slip'],
  ['ranger', 3, 2, 'right', 'arrow', 'pin'],
  ['rogue', 3, 2, 'left', 'shadow', 'slip'],
  ['sorcerer', 3, 1, 'front', 'fireball', 'burn'],
  ['wizard', 3, 2, 'left', 'magicPuff', 'light'],
  ['monk', 2, 2, 'right', 'strike', 'bounce'],
  // 60-UI-SPEC.md Surface 6, with the pose from 60-APPROVALS.md.
  ['artificer', 2, 0, 'right', 'claw', 'toss'],
];

const PAIRS = [
  ['monk', 'mug', { cell: { row: 2, col: 2 }, faces: 'right', effect: 'strike', effectSmall: true, fate: 'consume' }],
  ['bard', 'pie', { cell: { row: 3, col: 3 }, faces: 'left', effect: 'notes', fate: 'consume' }],
  ['sorcerer', 'snowball', { cell: { row: 3, col: 1 }, faces: 'front', effect: 'fireball', effectSmall: true, fate: 'puddle' }],
  ['ranger', 'tomato', { cell: { row: 3, col: 2 }, faces: 'right', effect: 'arrow', fate: 'pin' }],
] as const;

describe('class moves', () => {
  it('has a move for all eleven classes', () => {
    expect(Object.keys(CLASS_MOVES).sort()).toEqual(CLASSES.map(([c]) => c).sort());
  });

  it.each(CLASSES)('%s matches the spec', (c, row, col, faces, effect, fate) => {
    expect(CLASS_MOVES[c]).toEqual({ cell: { row, col }, faces, effect, fate });
  });

  it.each(PAIRS)('%s with a %s has its own move', (c, item, move) => {
    expect(resolveClassMove(c, item)).toBe(SPECIAL_MOVES[`${c}:${item}`]);
    expect(resolveClassMove(c, item)).toEqual(move);
  });

  it('has no other special pairs', () => {
    expect(Object.keys(SPECIAL_MOVES).sort()).toEqual(PAIRS.map(([c, i]) => `${c}:${i}`).sort());
  });

  it('falls back to the class move for every other combination', () => {
    for (const [c] of CLASSES) {
      for (const item of THROWABLE_IDS) {
        if (PAIRS.some(([pc, pi]) => pc === c && pi === item)) continue;
        expect(resolveClassMove(c, item)).toBe(CLASS_MOVES[c]);
      }
    }
  });

  it('points at a real cell and a drawn effect', () => {
    for (const move of [...Object.values(CLASS_MOVES), ...Object.values(SPECIAL_MOVES)]) {
      for (const n of [move!.cell.row, move!.cell.col]) {
        expect([0, 1, 2, 3]).toContain(n);
      }
      expect(EFFECT_ART[move!.effect]).toBeDefined();
    }
  });

  it('draws one still cell of the class sheet, mirrored on request', () => {
    const props = { avatarClass: 'ranger' as const, row: 3, col: 2, size: 48 };
    const { container, rerender } = render(createElement(SpriteCell, props));
    const cell = () => container.firstElementChild as HTMLElement;
    expect(cell().getAttribute('aria-hidden')).toBe('true');
    expect(cell().style.backgroundImage).toContain('/images/sprites/ranger.png');
    expect(cell().style.backgroundSize).toBe('400% 400%');
    expect(cell().style.backgroundPosition).toBe(`${200 / 3}% 100%`);
    expect(cell().style.transform).toBe('');
    rerender(createElement(SpriteCell, { ...props, mirrored: true }));
    expect(cell().style.transform).toBe('scaleX(-1)');
  });
});
