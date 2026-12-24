import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { Lobby, Player } from '@shared/gameEvents';
import { useGameState } from '@/lib/stores/useGameState';
import { useAudio } from '@/lib/stores/useAudio';
import { useQuality, QUALITY_BUDGETS } from '@/lib/settings/qualitySettings';
import { useThrowStore, THROW_TIMING, type ThrowEntry } from './throwStore';
import { splatSpot } from './throwMotion';

const playSplat = vi.fn();
const store = () => useThrowStore.getState();
const entries = () => store().entries;
const ids = () => entries().map((e) => e.throwId);
const tick = (ms: number) => vi.advanceTimersByTime(ms);

type Thrown = Parameters<ReturnType<typeof store>['receiveThrown']>[0];

function thrown(throwId: string, over: Partial<Thrown> = {}): Thrown {
  return {
    throwId,
    fromId: 'ana',
    targetId: 'sam',
    throwableId: 'tomato',
    outcome: 'hit',
    ...over,
  };
}

function entry(throwId: string): ThrowEntry {
  const found = entries().find((e) => e.throwId === throwId);
  if (!found) throw new Error(`no entry ${throwId}`);
  return found;
}

beforeEach(() => {
  vi.useFakeTimers();
  playSplat.mockClear();
  useAudio.setState({ playSplat });
  useQuality.setState({ effectiveLevel: 'high' });
  const players = ['me', 'ana', 'sam', 'bo'].map(
    (id) => ({ id, name: id === 'sam' ? 'Sam' : id }) as Player,
  );
  useGameState.setState({
    currentLobby: { id: 'l', players } as Lobby,
    currentPlayer: players[0],
  });
  store().reset();
  store().setReducedMotion(false);
  store().setActive(true);
});

afterEach(() => {
  store().reset();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('THROW_TIMING', () => {
  it('names every duration', () => {
    expect(THROW_TIMING).toEqual({
      flightMs: 650,
      blockFlightMs: 520,
      blockMoveMs: 700,
      markMs: 900,
      missMs: 900,
      missMarkMs: 1500,
      splatHoldMs: 3000,
      splatFadeMs: 1000,
      announceMs: 3000,
      reannounceMs: 100,
    });
  });
});

describe('a hit', () => {
  it('flies for 650ms, lands with one sound, fades from 3000ms and goes at 4000ms', () => {
    store().receiveThrown(thrown('t1'));
    expect(entry('t1')).toMatchObject({ kind: 'hit', stage: 'flight', fading: false });
    tick(649);
    expect(entry('t1').stage).toBe('flight');
    expect(playSplat).not.toHaveBeenCalled();

    tick(1);
    expect(entry('t1')).toMatchObject({ stage: 'result', fading: false, landedAt: Date.now() });
    expect(playSplat).toHaveBeenCalledTimes(1);

    tick(2999);
    expect(entry('t1').fading).toBe(false);
    tick(1);
    expect(entry('t1').fading).toBe(true);
    tick(999);
    expect(entries()).toHaveLength(1);
    tick(1);
    expect(entries()).toHaveLength(0);
    expect(playSplat).toHaveBeenCalledTimes(1);
  });

  it('carries the ids and the item', () => {
    store().receiveThrown(thrown('t1', { throwableId: 'mug' }));
    expect(entry('t1')).toMatchObject({ fromId: 'ana', targetId: 'sam', throwableId: 'mug' });
  });

  it('ignores a repeated throwId', () => {
    store().receiveThrown(thrown('t1'));
    store().receiveThrown(thrown('t1'));
    expect(entries()).toHaveLength(1);
  });
});

describe('splat spots', () => {
  it('are chosen at creation, differ before either lands and never change', () => {
    // `clash` is an id that would pick the same spot as 't1' on its own.
    store().receiveThrown(thrown('t1'));
    const first = entry('t1').spot;
    expect(first).toBe(splatSpot('t1', []));
    const clash = Array.from({ length: 100 }, (_, i) => `c${i}`).find(
      (id) => splatSpot(id, []) === first,
    )!;
    store().receiveThrown(thrown(clash));
    const second = entry(clash).spot;
    expect(second).not.toBe(first);

    tick(THROW_TIMING.flightMs + THROW_TIMING.splatHoldMs);
    expect(entry('t1').spot).toBe(first);
    expect(entry(clash).spot).toBe(second);
  });

  it('count landed splats too, but not hits on another target', () => {
    store().receiveThrown(thrown('t1'));
    tick(THROW_TIMING.flightMs);
    const clash = Array.from({ length: 100 }, (_, i) => `c${i}`).find(
      (id) => splatSpot(id, []) === entry('t1').spot,
    )!;
    store().receiveThrown(thrown(clash, { targetId: 'bo' }));
    expect(entry(clash).spot).toBe(entry('t1').spot);
    store().drop(clash);
    store().receiveThrown(thrown(clash));
    expect(entry(clash).spot).not.toBe(entry('t1').spot);
  });
});

describe('a block', () => {
  const block = (id: string, over: Partial<Thrown> = {}) =>
    thrown(id, { outcome: 'blocked', blockerClass: 'monk', ...over });

  it('flies for 520ms, shows for 900ms and plays no sound', () => {
    store().receiveThrown(block('b1'));
    expect(entry('b1')).toMatchObject({ kind: 'blocked', stage: 'flight', blockerClass: 'monk' });
    tick(THROW_TIMING.blockFlightMs - 1);
    expect(entry('b1').stage).toBe('flight');
    tick(1);
    expect(entry('b1').stage).toBe('result');
    tick(THROW_TIMING.markMs - 1);
    expect(entries()).toHaveLength(1);
    tick(1);
    expect(entries()).toHaveLength(0);
    expect(playSplat).not.toHaveBeenCalled();
  });

  it('is replaced by a second block on the same target, not one on another', () => {
    store().receiveThrown(block('b1'));
    store().receiveThrown(block('other', { targetId: 'bo' }));
    tick(THROW_TIMING.blockFlightMs);
    store().receiveThrown(block('b2'));
    tick(THROW_TIMING.blockFlightMs);
    expect(ids()).toEqual(['other', 'b2']);
    // The first block's timer must not take the second one with it.
    tick(THROW_TIMING.markMs - 1);
    expect(ids()).toEqual(['b2']);
  });
});

describe('a miss', () => {
  const miss = { targetId: 'sam', throwableId: 'pie' } as const;

  it('flies for 900ms and is removed, with a local id and the viewer as thrower', () => {
    store().receiveMissed(miss);
    store().receiveMissed(miss);
    const [a, b] = entries();
    expect(a).toMatchObject({ kind: 'missed', stage: 'flight', fromId: 'me', targetId: 'sam' });
    expect(a.throwId).toMatch(/^miss-\d+$/);
    expect(b.throwId).not.toBe(a.throwId);
    tick(THROW_TIMING.missMs - 1);
    expect(entries()).toHaveLength(2);
    tick(1);
    expect(entries()).toHaveLength(0);
    expect(playSplat).not.toHaveBeenCalled();
  });

  it('is a 1500ms result with reduced motion', () => {
    store().setReducedMotion(true);
    store().receiveMissed(miss);
    expect(entries()[0]).toMatchObject({ kind: 'missed', stage: 'result' });
    tick(THROW_TIMING.missMarkMs - 1);
    expect(entries()).toHaveLength(1);
    tick(1);
    expect(entries()).toHaveLength(0);
  });
});

describe('reduced motion', () => {
  beforeEach(() => store().setReducedMotion(true));

  it('shows a hit at once with its sound, and removes it at 4000ms without fading', () => {
    store().receiveThrown(thrown('t1'));
    expect(entry('t1').stage).toBe('result');
    expect(playSplat).toHaveBeenCalledTimes(1);
    tick(3999);
    expect(entry('t1').fading).toBe(false);
    tick(1);
    expect(entries()).toHaveLength(0);
  });

  it('shows a block at once, and a second one replaces it', () => {
    store().receiveThrown(thrown('b1', { outcome: 'blocked' }));
    store().receiveThrown(thrown('b2', { outcome: 'blocked' }));
    expect(ids()).toEqual(['b2']);
    expect(entry('b2').stage).toBe('result');
  });
});

describe('caps', () => {
  beforeEach(() => useQuality.setState({ effectiveLevel: 'low' }));

  it('skips the flight once the flight cap is reached', () => {
    const cap = QUALITY_BUDGETS.low.maxThrowsInFlight;
    for (let i = 0; i < cap; i++) store().receiveThrown(thrown(`t${i}`, { targetId: `p${i}` }));
    expect(entries().every((e) => e.stage === 'flight')).toBe(true);

    store().receiveThrown(thrown('over', { targetId: 'sam' }));
    expect(entry('over').stage).toBe('result');
    expect(playSplat).toHaveBeenCalledTimes(1);
    store().receiveMissed({ targetId: 'sam', throwableId: 'pie' });
    expect(entries().at(-1)).toMatchObject({ kind: 'missed', stage: 'result' });
    // A skipped flight is not reduced motion: the splat still fades.
    tick(THROW_TIMING.splatHoldMs);
    expect(entry('over').fading).toBe(true);
  });

  it('removes the oldest splat on an avatar over its cap', () => {
    for (const id of ['t1', 't2', 't3']) {
      store().receiveThrown(thrown(id));
      tick(THROW_TIMING.flightMs);
    }
    expect(QUALITY_BUDGETS.low.maxSplatsPerAvatar).toBe(1);
    expect(ids()).toEqual(['t3']);
  });

  it('removes the oldest splat on the table over the table cap, and its timers', () => {
    const cap = QUALITY_BUDGETS.low.maxSplats;
    // Reduced motion lands them all in one instant, before any times out.
    store().setReducedMotion(true);
    for (let i = 0; i <= cap; i++) store().receiveThrown(thrown(`r${i}`, { targetId: `p${i}` }));
    expect(entries()).toHaveLength(cap);
    expect(ids()[0]).toBe('r1');
    expect(vi.getTimerCount()).toBe(cap);
  });

  it('keeps landed splats in landing order, newest last', () => {
    useQuality.setState({ effectiveLevel: 'high' });
    store().receiveThrown(thrown('slow'));
    store().receiveThrown(thrown('quick', { outcome: 'blocked' }));
    store().receiveThrown(thrown('later'));
    tick(THROW_TIMING.flightMs);
    expect(ids()).toEqual(['quick', 'slow', 'later']);
  });
});

describe('dropping', () => {
  it('adds nothing while inactive', () => {
    store().setActive(false);
    store().receiveThrown(thrown('t1', { fromId: 'me' }));
    store().receiveMissed({ targetId: 'sam', throwableId: 'pie' });
    expect(entries()).toHaveLength(0);
    expect(store().announcement).toBe('');
    store().setActive(true);
    expect(entries()).toHaveLength(0);
  });

  it('adds nothing while the tab is hidden', () => {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    store().receiveThrown(thrown('t1', { fromId: 'me' }));
    store().receiveMissed({ targetId: 'sam', throwableId: 'pie' });
    expect(entries()).toHaveLength(0);
    expect(store().announcement).toBe('');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('drop removes one entry and its timers', () => {
    store().receiveThrown(thrown('t1'));
    store().drop('t1');
    expect(entries()).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(playSplat).not.toHaveBeenCalled();
  });
});

describe('announcement', () => {
  it.each([
    ['hit', 'Your tomato hit Sam.'],
    ['blocked', 'Sam blocked your tomato.'],
  ] as const)('announces an own %s when it arrives, for 3000ms', (outcome, text) => {
    store().receiveThrown(thrown('t1', { fromId: 'me', outcome }));
    expect(store().announcement).toBe(text);
    tick(THROW_TIMING.announceMs - 1);
    expect(store().announcement).toBe(text);
    tick(1);
    expect(store().announcement).toBe('');
  });

  it('announces a miss', () => {
    store().receiveMissed({ targetId: 'sam', throwableId: 'tomato' });
    expect(store().announcement).toBe('Your tomato missed Sam.');
  });

  it('gives a newer message its own 3000ms', () => {
    store().receiveThrown(thrown('t1', { fromId: 'me' }));
    tick(2000);
    store().receiveMissed({ targetId: 'sam', throwableId: 'mug' });
    tick(2000);
    expect(store().announcement).toBe('Your mug missed Sam.');
  });

  it('empties the region before saying the same thing again', () => {
    const text = 'Your tomato hit Sam.';
    store().receiveThrown(thrown('t1', { fromId: 'me' }));
    tick(2000);
    store().receiveThrown(thrown('t2', { fromId: 'me' }));
    expect(store().announcement).toBe('');
    tick(THROW_TIMING.reannounceMs);
    expect(store().announcement).toBe(text);
    tick(THROW_TIMING.announceMs - THROW_TIMING.reannounceMs - 1);
    expect(store().announcement).toBe(text);
    tick(1);
    expect(store().announcement).toBe('');
  });

  it("stays empty for other people's throws", () => {
    store().receiveThrown(thrown('t1'));
    store().receiveThrown(thrown('t2', { targetId: 'me', outcome: 'blocked' }));
    expect(store().announcement).toBe('');
  });
});

describe('cooldown, flip lock and reset', () => {
  it('cools down for 2000ms', () => {
    store().startCooldown();
    tick(1999);
    expect(store().coolingDown).toBe(true);
    tick(1);
    expect(store().coolingDown).toBe(false);
  });

  it('locks for the flip for 1500ms', () => {
    store().lockForFlip();
    tick(1499);
    expect(store().flipLocked).toBe(true);
    tick(1);
    expect(store().flipLocked).toBe(false);
  });

  it('restarts a running cooldown', () => {
    store().startCooldown();
    tick(1500);
    store().startCooldown();
    tick(1500);
    expect(store().coolingDown).toBe(true);
  });

  const busy = () => {
    store().receiveThrown(thrown('t1', { fromId: 'me' }));
    store().receiveThrown(thrown('t2', { outcome: 'blocked' }));
    store().receiveMissed({ targetId: 'sam', throwableId: 'pie' });
    store().startCooldown();
    store().lockForFlip();
  };
  const idle = {
    active: false,
    entries: [],
    coolingDown: false,
    flipLocked: false,
    announcement: '',
  };

  it('reset clears entries, flags, announcement and every timer', () => {
    busy();
    store().reset();
    expect(store()).toMatchObject(idle);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('setActive(false) does the same', () => {
    busy();
    store().setActive(false);
    expect(store()).toMatchObject(idle);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reset keeps the reduced-motion flag, which mirrors a preference', () => {
    store().setReducedMotion(true);
    store().reset();
    expect(store().reducedMotion).toBe(true);
  });
});
