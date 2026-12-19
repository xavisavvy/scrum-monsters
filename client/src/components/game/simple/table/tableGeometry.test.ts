import { describe, it, expect } from 'vitest';
import {
  getTableLayout,
  getSeatPosition,
  getFlipRanks,
  getFlipDelayMs,
  getSeatRects,
  getSeatSize,
  getTableExtentPct,
  SEAT_METRICS,
  PORTRAIT_OVAL_MIN_PCT,
  TABLE_SEATS_PER_TEAM,
  type SeatTeam,
  type TableLayout,
} from './tableGeometry';

const TEAMS: SeatTeam[] = ['developers', 'qa'];
const LAYOUTS: TableLayout[] = ['wide', 'portrait'];
const BOX = { wide: { w: 800, h: 400 }, portrait: { w: 320, h: 427 } };
const MAX_SEATS = 64;

describe('getTableLayout', () => {
  it('switches at 640px', () => {
    expect(getTableLayout(639)).toBe('portrait');
    expect(getTableLayout(640)).toBe('wide');
    expect(getTableLayout(1280)).toBe('wide');
  });

  it('uses the wide oval on a landscape phone', () => {
    expect(getTableLayout(619, { width: 667, height: 375 })).toBe('wide');
    expect(getTableLayout(576, { width: 624, height: 360 })).toBe('wide');
    expect(getTableLayout(575, { width: 623, height: 360 })).toBe('portrait');
  });

  it('keeps the tall oval on a portrait phone', () => {
    expect(getTableLayout(295, { width: 375, height: 812 })).toBe('portrait');
    expect(getTableLayout(600, { width: 600, height: 900 })).toBe('portrait');
  });
});

describe('getSeatPosition compact', () => {
  it('pulls wide seats toward the centre line on a compact table', () => {
    for (const team of ['developers', 'qa'] as const) {
      for (let i = 0; i < 12; i++) {
        const full = getSeatPosition(i, team, 'wide');
        const compact = getSeatPosition(i, team, 'wide', true);
        expect(compact.y).toBeCloseTo(full.y);
        expect(compact.x - 50).toBeCloseTo((full.x - 50) * 0.95);
        expect(Math.abs(compact.x - 50)).toBeLessThanOrEqual(Math.abs(full.x - 50));
      }
    }
  });
  it('leaves the portrait layout alone', () => {
    expect(getSeatPosition(3, 'qa', 'portrait', true)).toEqual(getSeatPosition(3, 'qa', 'portrait'));
  });
});

describe('getSeatPosition', () => {
  it('is finite for every index, team and layout', () => {
    for (const layout of LAYOUTS)
      for (const team of TEAMS)
        for (let i = 0; i < MAX_SEATS; i++) {
          const p = getSeatPosition(i, team, layout);
          expect(Number.isFinite(p.x)).toBe(true);
          expect(Number.isFinite(p.y)).toBe(true);
          expect(Number.isFinite(p.angle)).toBe(true);
        }
  });

  it('treats NaN, negative and fractional input as a floored non-negative index', () => {
    for (const layout of LAYOUTS)
      for (const team of TEAMS) {
        const zero = getSeatPosition(0, team, layout);
        expect(getSeatPosition(NaN, team, layout)).toEqual(zero);
        expect(getSeatPosition(-5, team, layout)).toEqual(zero);
        expect(getSeatPosition(Infinity, team, layout)).toEqual(zero);
        expect(getSeatPosition(2.9, team, layout)).toEqual(getSeatPosition(2, team, layout));
      }
  });

  it('keeps Developers left and QA right', () => {
    for (const layout of LAYOUTS)
      for (let i = 0; i < MAX_SEATS; i++) {
        expect(getSeatPosition(i, 'developers', layout).x).toBeLessThan(50);
        expect(getSeatPosition(i, 'qa', layout).x).toBeGreaterThan(50);
      }
  });

  it('is stable across calls', () => {
    for (const layout of LAYOUTS)
      expect(getSeatPosition(7, 'qa', layout)).toEqual(getSeatPosition(7, 'qa', layout));
  });

  it('never overlaps two seats (>= 44px apart)', () => {
    for (const layout of LAYOUTS) {
      const { w, h } = BOX[layout];
      const pts: { x: number; y: number; k: string }[] = [];
      for (const team of TEAMS)
        for (let i = 0; i < MAX_SEATS; i++) {
          const p = getSeatPosition(i, team, layout);
          pts.push({ x: (p.x / 100) * w, y: (p.y / 100) * h, k: `${team}${i}` });
        }
      for (let a = 0; a < pts.length; a++)
        for (let b = a + 1; b < pts.length; b++) {
          const d = Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y);
          if (d < 44) throw new Error(`${layout}: ${pts[a].k} and ${pts[b].k} are ${d.toFixed(1)}px apart`);
        }
    }
  });

  it('keeps width bounded', () => {
    for (const team of TEAMS)
      for (let i = 0; i < MAX_SEATS; i++) {
        const p = getSeatPosition(i, team, 'portrait');
        expect(p.x).toBeGreaterThanOrEqual(-15);
        expect(p.x).toBeLessThanOrEqual(115);
        const w = getSeatPosition(i, team, 'wide');
        expect(w.x).toBeGreaterThanOrEqual(-25);
        expect(w.x).toBeLessThanOrEqual(125);
      }
  });

  it('puts table seats on the rim and the rest on stools', () => {
    for (const layout of LAYOUTS)
      for (const team of TEAMS) {
        for (let i = 0; i < TABLE_SEATS_PER_TEAM; i++)
          expect(getSeatPosition(i, team, layout).ring).toBe(0);
        for (let i = TABLE_SEATS_PER_TEAM; i < MAX_SEATS; i++)
          expect(getSeatPosition(i, team, layout).ring).toBeGreaterThanOrEqual(1);
      }
  });
});

describe('getFlipRanks', () => {
  it('ranks by x then y', () => {
    const ranks = getFlipRanks([
      { id: 'a', x: 70, y: 50 },
      { id: 'b', x: 10, y: 20 },
      { id: 'c', x: 10, y: 80 },
    ]);
    expect(ranks.get('b')).toBe(0);
    expect(ranks.get('c')).toBe(1);
    expect(ranks.get('a')).toBe(2);
  });
});

describe('getFlipDelayMs', () => {
  it('staggers after a 300ms beat', () => {
    expect(getFlipDelayMs(0, 8)).toBe(300);
    expect(getFlipDelayMs(3, 8)).toBe(300 + 3 * 40);
    expect(getFlipDelayMs(31, 32)).toBeCloseTo(300 + 31 * 18.75);
    expect(getFlipDelayMs(31, 32)).toBeLessThan(900);
  });
});

describe('seat box model', () => {
  const box = { w: 928, h: 464 };
  it('sizes the rects from SEAT_METRICS with the card toward the centre line', () => {
    const pos = { x: 20, y: 50, angle: 0, ring: 0 };
    const r = getSeatRects(pos, 'wide', box, { canManage: false });
    const m = SEAT_METRICS.wide;
    expect(r.avatar.right - r.avatar.left).toBe(m.avatarPx);
    expect(r.card.right - r.card.left).toBe(m.cardW);
    expect(r.card.bottom - r.card.top).toBe(m.cardH);
    const cx = 0.2 * box.w;
    expect((r.card.left + r.card.right) / 2).toBeCloseTo(cx + m.cardDx);
    expect(r.actions).toBeUndefined();
    expect(r.row.right - r.row.left).toBe(m.nameMaxPx);
  });
  it('mirrors a QA seat about the centre line', () => {
    const dev = getSeatRects({ x: 20, y: 40, angle: 10, ring: 0 }, 'wide', box, { canManage: true });
    const qa = getSeatRects({ x: 80, y: 40, angle: 170, ring: 0 }, 'wide', box, { canManage: true });
    expect(qa.card.left).toBeCloseTo(box.w - dev.card.right);
    expect(qa.avatar.left).toBeCloseTo(box.w - dev.avatar.right);
    expect(qa.actions!.left).toBeCloseTo(box.w - dev.actions!.right);
    expect(qa.row.left).toBeCloseTo(box.w - dev.row.right);
  });
  it('widens the wide row by the actions button only for the host', () => {
    const pos = { x: 20, y: 40, angle: 10, ring: 0 };
    const host = getSeatRects(pos, 'wide', box, { canManage: true });
    expect(host.row.right - host.row.left).toBe(72 + 44);
    expect(host.actions!.bottom - host.actions!.top).toBe(44);
  });
  it('puts the portrait actions button on the outer side of the avatar', () => {
    const r = getSeatRects({ x: 4, y: 30, angle: 20, ring: 0 }, 'portrait', { w: 240, h: 400 }, { canManage: true });
    expect(r.actions!.right).toBeCloseTo(r.avatar.left);
  });
  it('maps layout and compact to a seat size', () => {
    expect(getSeatSize('portrait', true)).toBe('portrait');
    expect(getSeatSize('wide', true)).toBe('compact');
    expect(getSeatSize('wide', false)).toBe('wide');
  });
  describe('getTableExtentPct', () => {
    it('is 100 for wide and for an empty table', () => {
      expect(getTableExtentPct([], 'portrait', false)).toEqual({ ovalPct: 100, bottomPct: 100 });
      const e = getTableExtentPct([{ seatIndex: 0, y: 3 }], 'wide', false);
      expect(e.ovalPct).toBe(100);
      expect(e.bottomPct).toBe(100);
    });
    it('extends below the oval for stool rows', () => {
      const e = getTableExtentPct([{ seatIndex: 10, y: 140 }], 'wide', true);
      expect(e.ovalPct).toBe(100);
      expect(e.bottomPct).toBeGreaterThan(140);
    });
    it('shrinks the portrait oval when only the top rim rows are used', () => {
      const few = getTableExtentPct([{ seatIndex: 1, y: 29 }], 'portrait', false);
      expect(few.ovalPct).toBeLessThan(100);
      expect(few.ovalPct).toBeGreaterThanOrEqual(PORTRAIT_OVAL_MIN_PCT);
      expect(getTableExtentPct([{ seatIndex: 0, y: 15 }], 'portrait', false).ovalPct).toBe(PORTRAIT_OVAL_MIN_PCT);
      expect(getTableExtentPct([{ seatIndex: 5, y: 85 }], 'portrait', false).ovalPct).toBe(100);
      expect(getTableExtentPct([{ seatIndex: 6, y: 99 }], 'portrait', false).ovalPct).toBe(100);
    });
    it('does not depend on list order', () => {
      const a = [{ seatIndex: 0, y: 15 }, { seatIndex: 3, y: 57 }];
      expect(getTableExtentPct([...a].reverse(), 'portrait', false)).toEqual(getTableExtentPct(a, 'portrait', false));
    });
  });
});
