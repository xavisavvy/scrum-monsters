import { describe, expect, it } from 'vitest';
import { layoutHeroLine, type HeroLinePlayer } from './heroLineSlots';

/** `count` players p0, p1, ... with `down` teammates lying from p1 on. */
function party(count: number, down = 0): HeroLinePlayer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i}`,
    state: i >= 1 && i <= down ? 'downed' : 'standing',
  }));
}

const lay = (players: HeroLinePlayer[], width: number, ownId = 'p0', compact = false) =>
  layoutHeroLine({ players, ownId, width, compact });

const total = (layout: ReturnType<typeof layoutHeroLine>) =>
  layout.places.reduce((sum, p) => sum + p.width, 0) + (layout.hidden > 0 ? 44 : 0);

const ids = (layout: ReturnType<typeof layoutHeroLine>) => layout.places.map(p => p.id);

describe('layoutHeroLine', () => {
  it.each([1, 2, 3, 4])('names everyone for %i players at 359', count => {
    const layout = lay(party(count), 359);
    expect(layout.mode).toBe('named');
    expect(layout.places.map(p => p.width)).toEqual(Array(count).fill(88));
    expect(layout.hidden).toBe(0);
  });

  // The UI-SPEC table: 3 down, 32 players.
  it.each([
    ['375 upright', 359, 3, 28, 352],
    ['390 upright', 374, 3, 28, 352],
    ['667x375 sideways, voting', 317, 2, 28, 308],
    ['844x390 notched, voting', 359, 3, 28, 352],
    ['667x375 and 667x325, after voting', 451, 3, 28, 352],
    ['844x390 notched, after voting', 534, 3, 28, 352],
  ])('%s', (_name, width, downedShown, hidden, widest) => {
    const layout = lay(party(32, 3), width);
    expect(layout.mode).toBe('slots');
    expect(layout.places.filter(p => p.id !== 'p0' && p.width === 88)).toHaveLength(downedShown);
    expect(layout.hidden).toBe(hidden);
    expect(total(layout)).toBe(widest);
    expect(ids(layout)).toContain('p0');
  });

  it('shows 1 standing hero beside 2 downed ones at 317', () => {
    const layout = lay(party(32, 3), 317);
    expect(layout.places.filter(p => p.width === 44).map(p => p.id).sort()).toEqual(['p0', 'p4']);
  });

  it('shows 7 heroes and +25 for 32 standing players at 359', () => {
    const layout = lay(party(32), 359);
    expect(layout.places).toHaveLength(7);
    expect(layout.hidden).toBe(25);
    expect(total(layout)).toBe(352);
  });

  it('names 5 players at 451 and uses slots for 6', () => {
    expect(lay(party(5), 451).mode).toBe('named');
    const six = lay(party(6), 451);
    expect(six.mode).toBe('slots');
    expect(six.places).toHaveLength(6);
  });

  it('charges you 1 slot when you are down and always shows you', () => {
    const players = party(32);
    players[20] = { id: 'p20', state: 'downed' };
    const layout = lay(players, 359, 'p20');
    expect(layout.places.find(p => p.id === 'p20')?.width).toBe(44);
    expect(layout.places).toHaveLength(7);
    // All fit: you 1 + 3 downed 6 + 1 standing = 8 slots.
    const full = party(5, 3);
    full[4] = { id: 'p4', state: 'standing' };
    full[0] = { id: 'p0', state: 'downed' };
    expect(lay(full, 359).hidden).toBe(0);
  });

  it('never names anyone in the compact band', () => {
    const layout = lay(party(1), 600, 'p0', true);
    expect(layout.mode).toBe('slots');
    expect(layout.places).toEqual([{ id: 'p0', width: 44 }]);
  });

  it('puts you in the middle, others right then left in lobby order', () => {
    expect(ids(lay(party(5), 317, 'p0', true))).toEqual(['p4', 'p2', 'p0', 'p1', 'p3']);
    // Others p0, p1, p3: p0 right, p1 left, p3 right.
    expect(ids(lay(party(4), 317, 'p2', true))).toEqual(['p1', 'p2', 'p0', 'p3']);
  });

  it('moves nobody when a player joins at the end', () => {
    for (let count = 1; count < 7; count++) {
      const before = ids(lay(party(count), 359, 'p0', true));
      const after = ids(lay(party(count + 1), 359, 'p0', true));
      expect(after.filter(id => before.includes(id))).toEqual(before);
    }
  });

  it('never gets wider than the line, and always shows you', () => {
    const wrong: string[] = [];
    for (let width = 283; width <= 600; width++) {
      for (let count = 1; count <= 32; count++) {
        for (let down = 0; down <= 5 && down < count; down++) {
          for (const compact of [false, true]) {
            const layout = lay(party(count, down), width, 'p0', compact);
            const shown = layout.places.length + layout.hidden;
            if (total(layout) > width || shown !== count || !ids(layout).includes('p0')) {
              wrong.push(`${width} ${count} ${down} ${compact}`);
            }
          }
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});
