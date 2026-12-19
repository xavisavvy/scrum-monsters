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
  TABLE_TOP_CLEARANCE_PX,
  CENTRE_TEXT_BOX_PX,
  type Rect,
  type SeatRects,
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
  it('pulls wide rim seats toward the centre line on a compact table', () => {
    for (const team of ['developers', 'qa'] as const) {
      for (let i = 0; i < TABLE_SEATS_PER_TEAM; i++) {
        const compact = getSeatPosition(i, team, 'wide', true);
        expect(compact.ring).toBe(0);
        expect(team === 'developers' ? compact.x < 50 : compact.x > 50).toBe(true);
        expect(compact.y).toBeGreaterThanOrEqual(0);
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

describe('drawn seat boxes', () => {
  // Real table box per viewport (SimpleScreen max-w, SimpleTable px-10 / px-6 gutters).
  const SCENARIOS = [
    { name: '320x640', layout: 'portrait', compact: false, w: 208, h: 346.7, margin: 56, nameMax: 64 },
    { name: '375x667', layout: 'portrait', compact: false, w: 240, h: 400, margin: 67.5, nameMax: 72 },
    { name: '640x900 portrait', layout: 'portrait', compact: false, w: 324, h: 540, margin: 158, nameMax: 72 },
    { name: '608x360', layout: 'wide', compact: true, w: 528, h: 330, margin: 40, nameMax: 56 },
    { name: '667x375', layout: 'wide', compact: true, w: 571, h: 356.9, margin: 48, nameMax: 56 },
    { name: '768x1024', layout: 'wide', compact: true, w: 672, h: 420, margin: 48, nameMax: 56 },
    { name: '1024x768', layout: 'wide', compact: false, w: 928, h: 464, margin: 48, nameMax: 72 },
    { name: '1280x800', layout: 'wide', compact: false, w: 928, h: 464, margin: 176, nameMax: 72 },
  ] as const;
  const TOL = 0.5;
  const hit = (a: Rect, b: Rect) =>
    a.left < b.right - TOL && a.right > b.left + TOL && a.top < b.bottom - TOL && a.bottom > b.top + TOL;
  const solids = (r: SeatRects) => [r.avatar, r.row, r.card];

  function build(sc: (typeof SCENARIOS)[number], perTeam: number) {
    const size = getSeatSize(sc.layout, sc.compact);
    const seats: { k: string; r: SeatRects; index: number; y: number }[] = [];
    for (const team of TEAMS)
      for (let i = 0; i < perTeam; i++) {
        const pos = getSeatPosition(i, team, sc.layout, sc.compact);
        seats.push({
          k: `${team}${i}`,
          index: i,
          y: pos.y,
          r: getSeatRects(pos, size, { w: sc.w, h: sc.h }, { canManage: true, nameMaxPx: sc.nameMax }),
        });
      }
    return seats;
  }

  for (const sc of SCENARIOS) {
    describe(sc.name, () => {
      const seats = build(sc, 32);
      it('no two seats overlap (solid parts, own card vs own row, actions buttons)', () => {
        for (const s of seats) if (hit(s.r.card, s.r.row)) throw new Error(`${s.k}: card hits own row`);
        for (let a = 0; a < seats.length; a++)
          for (let b = a + 1; b < seats.length; b++) {
            const A = seats[a];
            const B = seats[b];
            for (const x of solids(A.r))
              for (const y of solids(B.r))
                if (hit(x, y)) throw new Error(`${A.k} and ${B.k} solid parts overlap`);
            for (const [P, Q] of [[A, B], [B, A]] as const) {
              const act = P.r.actions!;
              if (hit(act, Q.r.actions!)) throw new Error(`${P.k} actions hits ${Q.k} actions`);
              if (hit(act, Q.r.avatar)) throw new Error(`${P.k} actions hits ${Q.k} avatar`);
              if (hit(act, Q.r.card)) throw new Error(`${P.k} actions hits ${Q.k} card`);
            }
          }
      });
      it('stays on screen and below the top clearance', () => {
        for (const s of seats)
          for (const r of [...solids(s.r), s.r.actions!]) {
            if (r.left < -sc.margin - TOL) throw new Error(`${s.k} past left edge: ${r.left}`);
            if (r.right > sc.w + sc.margin + TOL) throw new Error(`${s.k} past right edge: ${r.right}`);
            if (r.top < -TABLE_TOP_CLEARANCE_PX[sc.layout] - TOL) throw new Error(`${s.k} above clearance: ${r.top}`);
          }
      });
      if (sc.layout === 'wide')
        it('keeps solid parts off the centre text', () => {
          const c: Rect = {
            left: sc.w / 2 - CENTRE_TEXT_BOX_PX.w / 2,
            right: sc.w / 2 + CENTRE_TEXT_BOX_PX.w / 2,
            top: sc.h / 2 - CENTRE_TEXT_BOX_PX.h / 2,
            bottom: sc.h / 2 + CENTRE_TEXT_BOX_PX.h / 2,
          };
          for (const s of seats)
            for (const r of solids(s.r)) if (hit(r, c)) throw new Error(`${s.k} hits the centre text`);
        });
      it('fits inside the table extent for 1..32 seats per team', () => {
        for (let n = 1; n <= 32; n++) {
          const sub = seats.filter((s) => s.index < n);
          const ext = getTableExtentPct(
            sub.map((s) => ({ seatIndex: s.index, y: s.y })),
            sc.layout,
            sc.compact,
          );
          for (const s of sub)
            for (const r of [...solids(s.r), s.r.actions!])
              if (r.bottom > (ext.bottomPct / 100) * sc.h + TOL)
                throw new Error(`n=${n} ${s.k} bottom ${r.bottom} past extent ${ext.bottomPct}%`);
        }
      });
    });
  }

  it('gives a 667x375 phone the wide oval', () => {
    expect(getTableLayout(619, { width: 667, height: 375 })).toBe('wide');
  });

  it('never moves a seat when another is added or removed', () => {
    for (const layout of LAYOUTS)
      for (const team of TEAMS)
        for (const compact of [false, true])
          for (let i = 0; i < 40; i++)
            expect(getSeatPosition(i, team, layout, compact)).toEqual(getSeatPosition(i, team, layout, compact));
  });
});
