import { describe, it, expect } from 'vitest';
import { spawnAfterimage, pruneAfterimages, type Afterimage } from './afterimages';

const img = (n: number, timestamp = n): Afterimage => ({
  id: `a${n}`, playerId: 'p', x: 0, y: 0, timestamp, type: 'haste',
});

describe('afterimages', () => {
  it('keeps at most 10, dropping the oldest', () => {
    let list: Afterimage[] = [];
    for (let i = 0; i < 15; i++) list = spawnAfterimage(list, img(i));
    expect(list).toHaveLength(10);
    expect(list[0].id).toBe('a5');
  });

  it('prunes entries 300 ms or older', () => {
    const list = [img(1, 0), img(2, 200), img(3, 400)];
    const out = pruneAfterimages(list, 500);
    expect(out.map((a) => a.id)).toEqual(['a3']);
    expect(pruneAfterimages(list, 350).map((a) => a.id)).toEqual(['a2', 'a3']);
  });

  it('returns the same array when nothing expires', () => {
    const list = [img(1, 100)];
    expect(pruneAfterimages(list, 150)).toBe(list);
  });
});
