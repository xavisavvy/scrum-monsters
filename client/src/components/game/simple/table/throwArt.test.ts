import { createElement } from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { THROWABLE_IDS } from '@shared/throwableTypes';
import { PixelArt } from './PixelArt';
import {
  EFFECT_ART,
  ITEM_ART,
  MARK_ART,
  PALETTE,
  SPLAT_ART,
  THROW_SIZES,
  gridToRects,
  seatSizeFromAvatarPx,
  type PixelGrid,
} from './throwArt';

const OUTLINE = '#14101c';

const groups: Array<[string, Record<string, PixelGrid>, number, number]> = [
  // name, set, grid size, fewest filled cells
  ['item', ITEM_ART, 12, 20],
  ['splat', SPLAT_ART, 16, 20],
  ['mark', MARK_ART, 16, 10],
  ['effect', EFFECT_ART, 16, 10],
];

const filled = (g: PixelGrid) => g.rows.join('').replace(/\./g, '').length;
const silhouette = (g: PixelGrid) => g.rows.map((r) => r.replace(/[^.]/g, '#')).join('\n');
const colours = (g: PixelGrid) => Object.values(g.palette);

describe('throwing pixel art', () => {
  it('draws every item, splat, effect and both marks', () => {
    expect(Object.keys(EFFECT_ART)).toEqual([
      'shield', 'holyShield', 'darkFlame', 'lightRays', 'notes', 'arrow',
      'shadow', 'fireball', 'magicPuff', 'strike', 'ash', 'puddle', 'claw',
    ]);
    expect(Object.keys(ITEM_ART)).toEqual([...THROWABLE_IDS]);
    expect(Object.keys(SPLAT_ART)).toEqual([...THROWABLE_IDS]);
    expect(Object.keys(MARK_ART)).toEqual(['block', 'miss']);
  });

  describe.each(groups)('%s grids', (_name, set, size, fewest) => {
    it.each(Object.entries(set))('%s is well formed', (_key, g) => {
      expect(g.rows).toHaveLength(size);
      for (const row of g.rows) {
        expect(row).toHaveLength(size);
        for (const char of row) {
          if (char !== '.') expect(g.palette[char]).toBeDefined();
        }
      }
      expect(new Set(colours(g)).size).toBeLessThanOrEqual(5);
      for (const colour of colours(g)) expect(Object.values(PALETTE)).toContain(colour);
      expect(filled(g)).toBeGreaterThanOrEqual(fewest);
    });

    it('differ by shape alone', () => {
      const shapes = Object.values(set).map(silhouette);
      expect(new Set(shapes).size).toBe(shapes.length);
    });
  });

  it('outlines items and marks in near-black, and no splat', () => {
    for (const g of [...Object.values(ITEM_ART), ...Object.values(MARK_ART)]) {
      expect(colours(g)).toContain(OUTLINE);
    }
    for (const g of Object.values(SPLAT_ART)) expect(colours(g)).not.toContain(OUTLINE);
  });

  it('outlines the solid props, and leaves glows, ash and puddle without one', () => {
    for (const [key, g] of Object.entries(EFFECT_ART)) {
      expect(colours(g).includes(OUTLINE), key).toBe(['shield', 'arrow', 'claw'].includes(key));
    }
  });

  it('merges a run of one colour into one rectangle', () => {
    const g: PixelGrid = { rows: ['aa.a', 'abba'], palette: { a: '#111111', b: '#222222' } };
    expect(gridToRects(g)).toEqual([
      { x: 0, y: 0, w: 2, fill: '#111111' },
      { x: 3, y: 0, w: 1, fill: '#111111' },
      { x: 0, y: 1, w: 1, fill: '#111111' },
      { x: 1, y: 1, w: 2, fill: '#222222' },
      { x: 3, y: 1, w: 1, fill: '#111111' },
    ]);
  });

  it('sizes art by seat size', () => {
    expect(THROW_SIZES.portrait).toEqual({ item: 18, splat: 16, effect: 32, mark: 16, badge: 12, stopPx: 5 });
    expect(THROW_SIZES.compact).toEqual({ item: 24, splat: 24, effect: 32, mark: 16, badge: 16, stopPx: 8 });
    expect(THROW_SIZES.wide).toEqual({ item: 24, splat: 32, effect: 48, mark: 32, badge: 16, stopPx: 12 });
  });

  it.each([
    [28, 'portrait'],
    [33, 'portrait'],
    [40, 'compact'],
    [45, 'wide'],
    [48, 'wide'],
  ])('reads a %ipx avatar as %s', (px, expected) => {
    expect(seatSizeFromAvatarPx(px)).toBe(expected);
  });

  it('renders a grid as a crisp, hidden SVG that can be mirrored', () => {
    const { container, rerender } = render(createElement(PixelArt, { grid: ITEM_ART.mug, size: 24 }));
    const svg = container.querySelector('svg')!;
    expect(svg.outerHTML).toContain('shape-rendering="crispEdges"');
    expect(svg.outerHTML).toContain('aria-hidden="true"');
    expect(svg.getAttribute('viewBox')).toBe('0 0 12 12');
    expect(svg.getAttribute('width')).toBe('24');
    expect(svg.querySelectorAll('rect')).toHaveLength(gridToRects(ITEM_ART.mug).length);
    rerender(createElement(PixelArt, { grid: ITEM_ART.mug, size: 24, flip: true }));
    expect(container.querySelector('svg')!.getAttribute('style')).toContain('scaleX(-1)');
  });
});
