import { describe, expect, it } from 'vitest';
import { fitName, planSeats, seatOrder, seatParts, type PlanVoter, type SeatPlan } from './phoneSeatPlan';
import type { SeatTeam } from '../table/tableGeometry';

/** The table's size per screen, for a host who votes. */
const AREAS = {
  '375x667': [359, 367],
  '667x375': [325.5, 352],
  '360x640': [344, 360],
  '640x360': [312, 337],
  '390x844': [374, 447],
  '844x390': [367, 346],
  '375x548': [359, 268],
  '360x560': [344, 280],
  '667x325': [325.5, 302],
} as const;
type Screen = keyof typeof AREAS;
const SCREENS = Object.keys(AREAS) as Screen[];

const team = (name: SeatTeam, count: number): PlanVoter[] =>
  Array.from({ length: count }, (_, i) => ({ id: `${name === 'qa' ? 'q' : 'd'}${i}`, team: name, seatIndex: i }));
const table = (devs: number, qa: number) => [...team('developers', devs), ...team('qa', qa)];

function plan(voters: PlanVoter[], [width, height]: readonly [number, number], ownId?: string): SeatPlan {
  const result = planSeats({ voters, ownId, width, height });
  if (!result) throw new Error('no plan');
  return result;
}

/** Shape, seat size, seats shown and "+N" of one team. */
function describeTeam(p: SeatPlan, name: SeatTeam) {
  const seats = p.seats.filter(s => s.team === name);
  const more = p.more.find(m => m.team === name);
  return {
    shape: seats[0].shape,
    size: `${Math.round(seats[0].width)}x${seats[0].height}`,
    shown: seats.length,
    hidden: more?.hiddenIds.length ?? 0,
  };
}

const ids = (p: SeatPlan) => p.seats.map(s => s.id);

describe('planSeats', () => {
  // The UI-SPEC table "Measured with 16 voters".
  it.each<[Screen, number, number, 'rows' | 'pairs', string, number, number]>([
    ['375x667', 8, 8, 'rows', '180x45', 8, 0],
    ['667x375', 8, 8, 'rows', '163x44', 8, 0],
    ['360x640', 8, 8, 'rows', '172x45', 8, 0],
    ['640x360', 8, 8, 'pairs', '78x80', 8, 0],
    ['390x844', 8, 8, 'rows', '187x55', 8, 0],
    ['844x390', 8, 8, 'pairs', '92x80', 8, 0],
    ['375x548', 8, 8, 'pairs', '90x67', 8, 0],
    ['360x560', 8, 8, 'pairs', '86x70', 8, 0],
    ['667x325', 8, 8, 'pairs', '81x75', 8, 0],
    ['375x667', 14, 2, 'pairs', '90x52', 14, 0],
    ['667x375', 14, 2, 'pairs', '81x50', 14, 0],
    ['360x640', 14, 2, 'pairs', '86x51', 14, 0],
    ['640x360', 14, 2, 'pairs', '78x48', 14, 0],
    ['390x844', 14, 2, 'pairs', '94x63', 14, 0],
    ['844x390', 14, 2, 'pairs', '92x49', 14, 0],
    ['375x548', 14, 2, 'pairs', '90x44', 11, 3],
    ['360x560', 14, 2, 'pairs', '86x46', 11, 3],
    ['667x325', 14, 2, 'pairs', '81x50', 11, 3],
    ['375x667', 16, 0, 'rows', '180x45', 16, 0],
    ['667x375', 16, 0, 'rows', '163x44', 16, 0],
    ['360x640', 16, 0, 'rows', '172x45', 16, 0],
    ['640x360', 16, 0, 'pairs', '78x80', 16, 0],
    ['390x844', 16, 0, 'rows', '187x55', 16, 0],
    ['844x390', 16, 0, 'pairs', '92x80', 16, 0],
    ['375x548', 16, 0, 'pairs', '90x67', 16, 0],
    ['360x560', 16, 0, 'pairs', '86x70', 16, 0],
    ['667x325', 16, 0, 'pairs', '81x75', 16, 0],
    ['375x667', 16, 16, 'rows', '180x45', 7, 9],
    ['667x375', 16, 16, 'rows', '163x44', 7, 9],
    ['360x640', 16, 16, 'rows', '172x45', 7, 9],
    ['640x360', 16, 16, 'pairs', '78x80', 7, 9],
    ['390x844', 16, 16, 'rows', '187x55', 7, 9],
    ['844x390', 16, 16, 'pairs', '92x80', 7, 9],
    ['375x548', 16, 16, 'pairs', '90x67', 7, 9],
    ['360x560', 16, 16, 'pairs', '86x70', 7, 9],
    ['667x325', 16, 16, 'pairs', '81x75', 7, 9],
  ])('%s with %i and %i: %s %s, %i shown, +%i', (screen, devs, qa, shape, size, shown, hidden) => {
    const p = plan(table(devs, qa), AREAS[screen]);
    expect(describeTeam(p, 'developers')).toEqual({ shape, size, shown, hidden });
    if (qa === devs) expect(describeTeam(p, 'qa')).toEqual({ shape, size, shown, hidden });
    if (qa === 2) expect(describeTeam(p, 'qa')).toMatchObject({ shape: 'rows', shown: 2, hidden: 0 });
  });

  it.each(SCREENS)('%s with 4 and 4: rows, 64px high', screen => {
    const p = plan(table(4, 4), AREAS[screen]);
    expect(p.rowHeight).toBe(64);
    expect(p.seats).toHaveLength(8);
    expect(p.seats.every(s => s.shape === 'rows')).toBe(true);
  });

  it.each(['375x667', '667x375'] as const)('%s shows everyone for every split of 16', screen => {
    for (let devs = 0; devs <= 16; devs++) {
      const p = plan(table(devs, 16 - devs), AREAS[screen]);
      expect(p.seats).toHaveLength(16);
      expect(p.more).toEqual([]);
    }
  });

  it('puts the last three behind +3, in seat order', () => {
    const p = plan(table(14, 2), AREAS['375x548']);
    expect(p.more).toHaveLength(1);
    expect(p.more[0].hiddenIds).toEqual(['d11', 'd12', 'd13']);
    // The twelfth place: right column of the last line.
    expect(p.more[0]).toMatchObject({ x: 89.75, y: 2 + 5 * 44, width: 89.75, height: 44 });
  });

  it('gives your own seat the last place before +N', () => {
    const p = plan(table(16, 16), AREAS['375x667'], 'd15');
    const devs = p.seats.filter(s => s.team === 'developers').map(s => s.id);
    expect(devs).toEqual(['d0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd15']);
    expect(p.more[0].hiddenIds).toEqual(['d6', 'd7', 'd8', 'd9', 'd10', 'd11', 'd12', 'd13', 'd14']);
  });

  it('keeps an empty seat number empty while there is room', () => {
    const voters = [0, 1, 3].map(n => ({ id: `d${n}`, team: 'developers' as const, seatIndex: n }));
    const p = plan([...voters, ...team('qa', 1)], AREAS['375x667']);
    const line = (id: string) => p.seats.find(s => s.id === id)!.y;
    expect(line('d1') - line('d0')).toBe(64);
    expect(line('d3') - line('d1')).toBe(128);
  });

  it.each([
    ['past the allowance', 8, AREAS['375x667'], 8],
    ['past the places', 9, [359, 176] as const, 1],
    ['a billion', 1e9, AREAS['375x667'], 1],
  ])('closes the gaps: %s', (_name, last, area, qa) => {
    const voters = [0, 1, last].map(n => ({ id: `d${n}`, team: 'developers' as const, seatIndex: n }));
    const p = plan([...voters, ...team('qa', qa)], area);
    const devs = p.seats.filter(s => s.team === 'developers');
    expect(devs.map(s => s.id)).toEqual(['d0', 'd1', `d${last}`]);
    expect(devs[2].y - devs[0].y).toBe(2 * p.rowHeight);
  });

  it('counts a negative or fractional seat number as missing', () => {
    const voters: PlanVoter[] = [
      { id: 'a', team: 'developers', seatIndex: -1 },
      { id: 'b', team: 'developers', seatIndex: 0.5 },
      { id: 'c', team: 'developers', seatIndex: NaN },
      { id: 'z', team: 'developers', seatIndex: 0 },
    ];
    expect(ids(plan([...voters, ...team('qa', 1)], AREAS['375x667']))).toEqual(['z', 'a', 'b', 'c', 'q0']);
  });

  it('puts a missing or repeated seat number last and loses nobody', () => {
    const voters: PlanVoter[] = [
      { id: 'none', team: 'developers' },
      { id: 'b', team: 'developers', seatIndex: 1 },
      { id: 'a', team: 'developers', seatIndex: 1 },
      { id: 'c', team: 'developers', seatIndex: 2 },
      { id: 'q', team: 'qa', seatIndex: 0 },
    ];
    const p = plan(voters, AREAS['375x667']);
    const line = (id: string) => (p.seats.find(s => s.id === id)!.y - p.board.y + 2) / p.rowHeight;
    expect(['a', 'c', 'b', 'none'].map(line)).toEqual([1, 2, 3, 4]);
  });

  it.each(['developers', 'qa'] as const)('gives %s both halves when alone, line by line', name => {
    const p = plan(team(name, 5), AREAS['375x667']);
    expect(p.seats.map(s => s.side)).toEqual(['left', 'right', 'left', 'right', 'left']);
    expect(p.seats.map(s => s.x)).toEqual([0, 179.5, 0, 179.5, 0]);
    expect(p.seats[1].y).toBe(p.seats[0].y);
    expect(p.seats[2].y).toBe(p.seats[0].y + 64);

    const pairs = plan(team(name, 16), AREAS['640x360']);
    expect(pairs.seats.slice(0, 5).map(s => s.side)).toEqual(['left', 'left', 'right', 'right', 'left']);
  });

  it('goes back to its half when the other team appears', () => {
    const p = plan(table(5, 1), AREAS['375x667']);
    for (const s of p.seats) {
      expect(s.side).toBe(s.team === 'qa' ? 'right' : 'left');
      expect(s.x).toBe(s.team === 'qa' ? 179.5 : 0);
    }
  });

  it('does not depend on the order of the list', () => {
    const voters: PlanVoter[] = [
      ...table(12, 10),
      { id: 'x', team: 'developers' },
      { id: 'y', team: 'developers', seatIndex: 3 },
    ];
    const mixed = voters.map((v, i) => ({ v, key: (i * 7) % voters.length })).sort((a, b) => a.key - b.key);
    for (const list of [[...voters].reverse(), mixed.map(m => m.v)]) {
      expect(plan(list, AREAS['375x667'], 'd11')).toEqual(plan(voters, AREAS['375x667'], 'd11'));
    }
  });

  it('has no plan without a size, and an empty one without voters', () => {
    for (const [width, height] of [[0, 367], [359, 0], [359, 43], [NaN, NaN]]) {
      expect(planSeats({ voters: table(2, 2), ownId: undefined, width, height })).toBeNull();
    }
    const empty = plan([], AREAS['375x667']);
    expect(empty.seats).toEqual([]);
    expect(empty.more).toEqual([]);
  });

  it('centres the lines, with the board just inside them', () => {
    const p = plan(table(4, 4), AREAS['375x667']);
    expect(p.seats[0].y).toBe(55);
    expect(p.board).toEqual({ x: 14, y: 57, width: 331, height: 252 });
  });

  it.each([...SCREENS.map(s => AREAS[s]), [359, 176] as const])(
    'at %d x %d boxes stay inside, apart and 44px high, and everyone counts',
    (width, height) => {
      const problems: string[] = [];
      for (let devs = 0; devs <= 32; devs++) {
        for (let qa = 0; qa <= 32; qa++) {
          const at = `${devs}/${qa}`;
          const ownId = devs > 0 ? `d${devs - 1}` : undefined;
          const p = plan(table(devs, qa), [width, height], ownId);
          const boxes = [...p.seats, ...p.more];
          const all = [...ids(p), ...p.more.flatMap(m => m.hiddenIds)];
          if (all.length !== devs + qa || new Set(all).size !== all.length) problems.push(`${at} people`);
          if (ownId && !ids(p).includes(ownId)) problems.push(`${at} own seat`);
          boxes.forEach((a, i) => {
            if (a.height < 44) problems.push(`${at} low`);
            if (a.x < 0 || a.y < 0 || a.x + a.width > width + 0.01 || a.y + a.height > height) {
              problems.push(`${at} outside`);
            }
            for (const b of boxes.slice(i + 1)) {
              const apart =
                a.x + a.width <= b.x + 0.01 || b.x + b.width <= a.x + 0.01 ||
                a.y + a.height <= b.y || b.y + b.height <= a.y;
              if (!apart) problems.push(`${at} overlap`);
            }
          });
        }
      }
      expect(problems).toEqual([]);
    }
  );
});

describe('seatOrder', () => {
  it('sorts one team by seat number, then id, and leaves the list alone', () => {
    const list: PlanVoter[] = [
      { id: 'n2', team: 'qa' },
      { id: 'b', team: 'qa', seatIndex: 1 },
      { id: 'n1', team: 'qa', seatIndex: -1 },
      { id: 'a', team: 'qa', seatIndex: 1 },
      { id: 'd', team: 'developers', seatIndex: 0 },
      { id: 'c', team: 'qa', seatIndex: 0 },
    ];
    const before = [...list];
    expect(seatOrder(list, 'qa').map(v => v.id)).toEqual(['c', 'a', 'b', 'n1', 'n2']);
    expect(list).toEqual(before);
  });
});

describe('seatParts', () => {
  const parts = (shape: 'rows' | 'pairs', width: number, height: number, wide = false) =>
    seatParts({ shape, width, height }, wide);

  it.each([
    ['rows', 179.5, 45, { heroPx: 32, cardWidth: 28, cardHeight: 32, nameLines: 2, charsPerLine: 8 }],
    ['rows', 162.75, 44, { heroPx: 32, cardWidth: 28, cardHeight: 32, nameLines: 2, charsPerLine: 7 }],
    ['rows', 179.5, 64, { heroPx: 40, cardWidth: 28, cardHeight: 40, nameLines: 3 }],
    ['rows', 162.75, 64, { heroPx: 32, cardWidth: 28, cardHeight: 40, nameLines: 3 }],
    ['pairs', 89.75, 44, { heroPx: 28, cardWidth: 28, nameLines: 1, charsPerLine: 7 }],
    ['pairs', 78, 80, { heroPx: 40, cardWidth: 28, cardHeight: 40, nameLines: 2, charsPerLine: 6 }],
  ] as const)('%s %d x %d', (shape, width, height, expected) => {
    expect(parts(shape, width, height)).toMatchObject(expected);
  });

  it('makes the hero give way to a wide card in the narrowest pair', () => {
    const p = parts('pairs', 78, 80, true);
    expect(p.cardWidth).toBe(40);
    expect(p.heroPx).toBe(30);
    expect(2 + p.heroPx + 4 + p.cardWidth + 2).toBeLessThanOrEqual(78);
  });

  it('fits every height from 44 to 80', () => {
    for (let height = 44; height <= 80; height++) {
      for (const wide of [false, true]) {
        for (const width of [78, 81.375, 86, 89.75, 93.5]) {
          const p = parts('pairs', width, height, wide);
          expect(p.heroPx + p.nameLines * 16).toBeLessThanOrEqual(height);
          expect(p.cardHeight).toBeLessThanOrEqual(p.heroPx);
          expect(p.heroPx + p.cardWidth + 8).toBeLessThanOrEqual(width);
        }
        for (const width of [156, 162.75, 172, 179.5, 187]) {
          const p = parts('rows', width, height, wide);
          expect(Math.max(p.heroPx, p.cardHeight, p.nameLines * 16)).toBeLessThanOrEqual(height);
          expect(p.heroPx + p.cardWidth + 16 + p.charsPerLine * 12).toBeLessThanOrEqual(width);
        }
      }
    }
  });

  it('bobs in rows, and in pairs only with room above the hero', () => {
    expect(parts('rows', 162.75, 44).bob).toBe(true);
    expect(parts('pairs', 89.75, 44).bob).toBe(false);
    expect(parts('pairs', 89.75, 72).bob).toBe(false);
    expect(parts('pairs', 89.75, 76).bob).toBe(true);
    expect(parts('pairs', 78, 80).bob).toBe(true);
  });

  it('keeps heroes between 28 and 40px for every split of 16 voters', () => {
    for (const screen of SCREENS) {
      for (let devs = 0; devs <= 16; devs++) {
        for (const seat of plan(table(devs, 16 - devs), AREAS[screen]).seats) {
          for (const wide of [false, true]) {
            const { heroPx } = seatParts(seat, wide);
            expect(heroPx).toBeGreaterThanOrEqual(28);
            expect(heroPx).toBeLessThanOrEqual(40);
          }
        }
      }
    }
  });
});

describe('fitName', () => {
  it.each<[string, number, number, string[]]>([
    ['Mia', 8, 2, ['Mia']],
    ['Preston', 8, 2, ['Preston']],
    ['Bartholomew Longfellow', 8, 2, ['Bartholo', 'mew Lon…']],
    ['Alexandria (2)', 7, 1, ['Al… (2)']],
    ['Alexandria (2)', 7, 2, ['Alexand', 'ria (2)']],
    ['Alexandria (2)', 7, 3, ['Alexand', 'ria (2)']],
    ['Bartholomew Longfellow (2)', 7, 2, ['Barthol', 'om… (2)']],
    ['Bartholomew Longfellow (12)', 6, 3, ['Bartho', 'lomew', '… (12)']],
    ['Stephanie', 8, 2, ['Stephan', 'ie']],
    ['Anna-Katarzyna', 13, 2, ['Anna-Katarzy', 'na']],
    // A space is used where the whole name still fits, and skipped where it would not.
    ['Mia Miller', 8, 2, ['Mia', 'Miller']],
    ['Jo Bartholomew', 7, 2, ['Jo Bart', 'holomew']],
    ['', 8, 2, ['']],
  ])('%s in %i x %i', (name, perLine, lines, expected) => {
    expect(fitName(name, perLine, lines)).toEqual(expected);
  });

  it('never splits an emoji or an accented letter', () => {
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
    const accented = 'e\u0301';
    expect(fitName(family.repeat(4), 3, 2)).toEqual([family.repeat(2), family.repeat(2)]);
    expect(fitName(family.repeat(9), 3, 1)).toEqual([`${family.repeat(2)}…`]);
    expect(fitName(accented.repeat(9), 3, 2)).toEqual([accented.repeat(3), `${accented.repeat(2)}…`]);
  });

  it('keeps to the lines for names of 1 to 40 characters, and shows what fits', () => {
    const letters = 'Anna Maria van der Longfellow-Smithson Jr';
    for (let length = 1; length <= 40; length++) {
      for (const base of [letters.slice(0, length).trim(), 'x'.repeat(length)]) {
        for (const name of [base, `${base} (2)`]) {
          for (const perLine of [6, 7, 8, 10]) {
            for (const lines of [1, 2, 3]) {
              const result = fitName(name, perLine, lines);
              const at = `${name} ${perLine}x${lines}: ${result.join('|')}`;
              expect(result.length, at).toBeLessThanOrEqual(lines);
              expect(result.every(l => l.length <= perLine), at).toBe(true);
              if (name !== base) expect(result[result.length - 1].endsWith('(2)'), at).toBe(true);
              if (name.length <= perLine) expect(result).toEqual([name]);
              const bare = (s: string) => s.replace(/ /g, '');
              const cut = result.some(l => l.includes('…'));
              if (name.length <= perLine * lines) expect(cut, at).toBe(false);
              if (!cut) expect(bare(result.join('')), at).toBe(bare(name));
            }
          }
        }
      }
    }
  });
});
