/** What a phone table adds to the throw layer (Phase 67): "+N" and the watching button. */
import { render, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { useQuality } from '@/lib/settings/qualitySettings';
import { ThrowLayer, type MeasureRect } from './ThrowLayer';
import { useThrowStore } from './throwStore';
import { THROW_SIZES } from './throwArt';

vi.mock('@/lib/stores/useAudio', () => ({
  useAudio: { getState: () => ({ playSplat: vi.fn() }) },
}));
// motion.div as a plain div that records what it was asked to animate.
vi.mock('framer-motion', () => ({
  useReducedMotion: () => false,
  motion: {
    div: ({ initial, animate, transition, ...props }: any) => (
      <div
        {...props}
        data-initial={JSON.stringify(initial)}
        data-animate={JSON.stringify(animate)}
        data-transition={JSON.stringify(transition)}
      />
    ),
  },
}));

const LAYER = { x: 0, y: 0, width: 360, height: 640 };

/** Test elements carry their rectangle; the layer is the only one without. */
const measure = vi.fn<MeasureRect>((el) => {
  const rect = (el as HTMLElement).dataset.rect;
  if (!rect) return LAYER;
  const [x, y, width, height] = rect.split(',').map(Number);
  return { x, y, width, height };
});

type Rects = Record<string, string>;
const SEATS: Rects = { d1: '20,100,40,40', q1: '300,100,40,40' };
const MORE: Rects = { developers: '20,400,28,28', qa: '300,400,28,28' };
const ANCHORS: Rects = { spectators: '160,600,44,44' };

function Box({ rect, content = true }: { rect: string; content?: boolean }) {
  return (
    <span data-testid="seat-avatar-box" data-rect={rect}>
      {content && (
        <span data-testid="seat-avatar-content">
          <span data-testid="seat-avatar-sprite" />
        </span>
      )}
    </span>
  );
}

interface TableProps {
  seats?: Rects;
  more?: Rects;
  anchors?: Rects;
  content?: boolean;
  layoutKey?: string;
}

function Table({ seats = SEATS, more = MORE, anchors = ANCHORS, content, layoutKey }: TableProps) {
  return (
    <div>
      {Object.entries(seats).map(([id, rect]) => (
        <div key={id} data-player-id={id}>
          <Box rect={rect} content={content} />
        </div>
      ))}
      {Object.entries(more).map(([team, rect]) => (
        <button key={team} data-throw-overflow={team}>
          <Box rect={rect} content={content} />
        </button>
      ))}
      {Object.entries(anchors).map(([name, rect]) => (
        <span key={name} data-throw-anchor={name} data-rect={rect} />
      ))}
      <ThrowLayer measure={measure} layoutKey={layoutKey} />
    </div>
  );
}

const TEAMS: Record<string, string> = {
  d1: 'developers',
  d2: 'developers',
  q1: 'qa',
  q2: 'qa',
  q3: 'qa',
  q4: 'qa',
  q5: 'qa',
  s1: 'spectators',
};

function seed(teams = TEAMS, me = 'd1') {
  const players = Object.entries(teams).map(([id, team]) => ({ id, name: id.toUpperCase(), team }));
  useGameState.setState({
    currentPlayer: players.find((p) => p.id === me) as any,
    currentLobby: { id: 'L1', gameMode: 'simple', gamePhase: 'battle', players } as any,
  });
}

const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

let ids = 0;
function thrown(extra: Record<string, unknown> = {}) {
  const throwId = `n${++ids}`;
  act(() =>
    useThrowStore.getState().receiveThrown({
      throwId,
      fromId: 'd1',
      targetId: 'q2',
      throwableId: 'tomato',
      outcome: 'hit',
      ...extra,
    } as any),
  );
  return throwId;
}
const missed = (targetId: string) =>
  act(() => useThrowStore.getState().receiveMissed({ targetId, throwableId: 'pie' }));
const isDropped = (throwId: string) =>
  !useThrowStore.getState().entries.some((e) => e.throwId === throwId);

const all = (testId: string, root?: Element) =>
  Array.from((root ?? document).querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`));
const inSeat = (id: string) =>
  document.querySelector<HTMLElement>(`[data-player-id="${id}"] [data-testid="seat-avatar-content"]`)!;
const inMore = (team = 'qa') =>
  document.querySelector<HTMLElement>(
    `[data-throw-overflow="${team}"] [data-testid="seat-avatar-content"]`,
  )!;
const splatIds = (root: Element) => all('throw-splat', root).map((s) => s.dataset.throwId);

/** Centre of the only item in the air, at its first or last keyframe. */
function itemAt(end: 'start' | 'end', size: keyof typeof THROW_SIZES) {
  const items = all('throw-item');
  expect(items).toHaveLength(1);
  const { x, y } = JSON.parse(items[0].dataset.animate!);
  const half = THROW_SIZES[size].item / 2;
  const i = end === 'start' ? 0 : -1;
  return { x: x.at(i) + half, y: y.at(i) + half };
}
const centre = (rect: string) => {
  const [x, y, width, height] = rect.split(',').map(Number);
  return { x: x + width / 2, y: y + height / 2 };
};

let animateSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  animateSpy = vi
    .spyOn(HTMLElement.prototype, 'animate')
    .mockImplementation(() => ({ cancel: vi.fn() }) as any);
  vi.useFakeTimers();
  measure.mockClear();
  useQuality.setState({ effectiveLevel: 'high', animations: 'full' });
  seed();
});
afterEach(() => {
  cleanup();
  useThrowStore.getState().reset();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('a throw at someone behind "+N"', () => {
  it('flies to the button of their team and leaves its splat there', () => {
    render(<Table />);
    const id = thrown();
    const end = itemAt('end', 'portrait');
    expect(end.x).toBeGreaterThan(300);
    expect(end.x).toBeLessThan(328);
    expect(end.y).toBeGreaterThan(400);
    expect(end.y).toBeLessThan(428);
    advance(650);
    expect(splatIds(inMore())).toEqual([id]);
    expect(all('throw-splat')).toHaveLength(1);
    expect(all('throw-splat')[0].style.width).toBe(`${THROW_SIZES.portrait.splat}px`);
  });

  it('goes to the seat when the target has one', () => {
    render(<Table />);
    const id = thrown({ targetId: 'q1' });
    advance(650);
    expect(splatIds(inSeat('q1'))).toEqual([id]);
    expect(splatIds(inMore())).toEqual([]);
  });

  it('is dropped when the target has left the lobby', () => {
    render(<Table />);
    const { q2: _left, ...rest } = TEAMS;
    seed(rest);
    expect(isDropped(thrown())).toBe(true);
  });

  it('is dropped without a seat and without a button of that team', () => {
    render(<Table more={{ developers: MORE.developers }} />);
    expect(isDropped(thrown())).toBe(true);
  });

  it('draws the newest three splats at most', () => {
    render(<Table />);
    const hits = ['q2', 'q3', 'q4', 'q5'].map((targetId) => {
      const id = thrown({ targetId });
      advance(100);
      return id;
    });
    advance(650);
    expect(splatIds(inMore())).toEqual(hits.slice(1));
  });

  it('shows a block as its mark only, with no class move', () => {
    render(<Table />);
    thrown({ outcome: 'blocked', blockerClass: 'bard' });
    expect(all('throw-bob')).toHaveLength(0);
    advance(520);
    expect(all('throw-mark', inMore()).map((m) => m.dataset.mark)).toEqual(['block']);
    expect(all('throw-move')).toHaveLength(0);
    // The same block at a seat has its move, so the check above means something.
    thrown({ targetId: 'q1', outcome: 'blocked', blockerClass: 'bard' });
    advance(520);
    expect(all('throw-move', inSeat('q1'))).toHaveLength(1);
  });

  it('does not wobble the button', () => {
    render(<Table />);
    thrown();
    advance(650);
    expect(animateSpy).not.toHaveBeenCalled();
    thrown({ targetId: 'q1' });
    advance(650);
    expect(animateSpy).toHaveBeenCalledTimes(1);
  });

  it('shows the same miss for everyone, with nothing about the target', () => {
    useQuality.setState({ animations: 'reduced' });
    const missAt = (extra: object) => {
      seed();
      const lobby = useGameState.getState().currentLobby!;
      const players = lobby.players.map((p) => (p.id === 'q2' ? { ...p, ...extra } : p));
      useGameState.setState({ currentLobby: { ...lobby, players } as any });
      const { unmount } = render(<Table />);
      missed('q2');
      expect(all('throw-mark', inMore()).map((m) => m.dataset.mark)).toEqual(['miss']);
      const drawn = inMore().parentElement!.outerHTML;
      expect(inMore().textContent).toBe('');
      unmount();
      return drawn;
    };
    expect(missAt({ allowThrows: false })).toBe(missAt({ allowThrows: true }));
  });

  it('keeps the other splats when the oldest one ends', () => {
    render(<Table />);
    thrown({ targetId: 'q2' });
    advance(1000);
    const second = thrown({ targetId: 'q3' });
    advance(650);
    const before = all('throw-splat', inMore())[1];
    expect(before.dataset.throwId).toBe(second);
    advance(3000);
    expect(all('throw-splat', inMore())).toEqual([before]);
    expect(all('throw-splat', inMore())[0]).toBe(before);
  });
});

describe('where a throw starts on a phone', () => {
  it('is the "+N" button for a thrower behind it', () => {
    render(<Table />);
    thrown({ fromId: 'd2', targetId: 'q1' });
    expect(itemAt('start', 'compact')).toEqual(centre(MORE.developers));
  });

  it('is the watching button for a spectator', () => {
    render(<Table />);
    thrown({ fromId: 's1', targetId: 'q1' });
    expect(itemAt('start', 'compact')).toEqual(centre(ANCHORS.spectators));
  });

  it("is the spectator's own anchor when there is one", () => {
    render(<Table anchors={{ ...ANCHORS, s1: '100,10,32,32' }} />);
    thrown({ fromId: 's1', targetId: 'q1' });
    expect(itemAt('start', 'compact')).toEqual({ x: 116, y: 26 });
  });

  it('is not the watching button for a voter without a place', () => {
    render(<Table more={{}} />);
    thrown({ fromId: 'd2', targetId: 'q1' });
    const half = THROW_SIZES.compact.item / 2;
    expect(itemAt('start', 'compact')).toEqual({ x: LAYER.width / 2, y: LAYER.height - half });
  });
});

describe('a changed layoutKey', () => {
  const PLACED = { ...SEATS, q2: '300,200,40,40' };

  it('fits a splat to the new size of its seat', () => {
    const { rerender } = render(<Table layoutKey="a" />);
    thrown({ targetId: 'q1' });
    advance(650);
    const width = () => all('throw-splat', inSeat('q1'))[0].style.width;
    expect(width()).toBe(`${THROW_SIZES.compact.splat}px`);
    rerender(<Table layoutKey="b" seats={{ ...SEATS, q1: '300,100,32,32' }} />);
    expect(width()).toBe(`${THROW_SIZES.portrait.splat}px`);
  });

  it('moves a splat along when its seat goes behind "+N"', () => {
    const { rerender } = render(<Table layoutKey="a" seats={PLACED} />);
    const id = thrown();
    advance(650);
    const old = inSeat('q2');
    expect(splatIds(old)).toEqual([id]);
    rerender(<Table layoutKey="b" />);
    expect(splatIds(inMore())).toEqual([id]);
    expect(splatIds(old)).toEqual([]);
  });

  it('moves a splat from "+N" to the seat its target gets, without a late wobble', () => {
    const { rerender } = render(<Table layoutKey="a" />);
    const id = thrown();
    advance(650);
    expect(splatIds(inMore())).toEqual([id]);
    rerender(<Table layoutKey="b" seats={PLACED} />);
    expect(splatIds(inSeat('q2'))).toEqual([id]);
    expect(splatIds(inMore())).toEqual([]);
    expect(animateSpy).not.toHaveBeenCalled();
  });

  it('leaves an item in the air on its path', () => {
    const { rerender } = render(<Table layoutKey="a" />);
    const id = thrown({ targetId: 'q1' });
    const item = all('throw-item')[0];
    const path = item.dataset.animate;
    rerender(<Table layoutKey="b" seats={{ ...SEATS, q1: '200,300,32,32' }} />);
    expect(all('throw-item')[0]).toBe(item);
    expect(item.dataset.animate).toBe(path);
    // It lands where the seat is now.
    advance(650);
    expect(splatIds(inSeat('q1'))).toEqual([id]);
    expect(all('throw-splat')[0].style.width).toBe(`${THROW_SIZES.portrait.splat}px`);
  });

  it.each([['a'], [undefined]])('measures nothing on a plain re-render with key %s', (key) => {
    const { rerender } = render(<Table layoutKey={key} />);
    thrown({ targetId: 'q1' });
    advance(650);
    measure.mockClear();
    rerender(<Table layoutKey={key} />);
    expect(measure).not.toHaveBeenCalled();
  });

  it('measures nothing without entries', () => {
    const { rerender } = render(<Table layoutKey="a" />);
    rerender(<Table layoutKey="b" />);
    expect(measure).not.toHaveBeenCalled();
  });
});

describe('the lookup', () => {
  it('counts a box without its content child as not found', () => {
    render(<Table content={false} />);
    expect(isDropped(thrown({ targetId: 'q1' }))).toBe(true);
    expect(isDropped(thrown({ targetId: 'q2' }))).toBe(true);
    expect(all('throw-layer')).toHaveLength(1);
  });

  it('compares ids and teams as data', () => {
    const hostile = '"] *';
    seed({ ...TEAMS, [hostile]: hostile });
    render(<Table />);
    expect(isDropped(thrown({ targetId: hostile }))).toBe(true);
    const id = thrown({ fromId: hostile, targetId: 'q1' });
    expect(isDropped(id)).toBe(false);
  });
});
