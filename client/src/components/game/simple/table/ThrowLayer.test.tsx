import { render, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { useQuality } from '@/lib/settings/qualitySettings';
import { ThrowLayer, type MeasureRect } from './ThrowLayer';
import { useThrowStore } from './throwStore';
import { SPLAT_SPOTS, flightPath, splatJitter, stopPoint } from './throwMotion';
import { THROW_SIZES } from './throwArt';

const motionPrefs = vi.hoisted(() => ({ reduced: false }));

vi.mock('@/lib/stores/useAudio', () => ({
  useAudio: { getState: () => ({ playSplat: vi.fn() }) },
}));
// motion.div as a plain div that records what it was asked to animate.
vi.mock('framer-motion', () => ({
  useReducedMotion: () => motionPrefs.reduced,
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

const LAYER = { x: 0, y: 0, width: 800, height: 400 };

/** Test elements carry their rectangle; the layer is the only one without. */
const measure: MeasureRect = (el) => {
  const rect = (el as HTMLElement).dataset.rect;
  if (!rect) return LAYER;
  const [x, y, width, height] = rect.split(',').map(Number);
  return { x, y, width, height };
};

interface Seat {
  id: string;
  rect: string;
}
const SEATS: Seat[] = [
  { id: 'p1', rect: '100,200,48,48' },
  { id: 'p2', rect: '500,200,48,48' },
  { id: 'p3', rect: '300,60,48,48' },
];

function Table({ seats = SEATS, bench = [] as Seat[] }) {
  return (
    <div>
      {seats.map((s) => (
        <div key={s.id} data-player-id={s.id}>
          <span data-testid="seat-avatar-box" data-rect={s.rect}>
            <span data-testid="seat-avatar-content">
              <span data-testid="seat-avatar-sprite" />
            </span>
          </span>
        </div>
      ))}
      {bench.map((s) => (
        <span key={s.id} data-throw-anchor={s.id} data-rect={s.rect} />
      ))}
      <ThrowLayer measure={measure} />
    </div>
  );
}

const players = ['p1', 'p2', 'p3', 's1'].map((id) => ({
  id,
  name: id.toUpperCase(),
  team: id === 's1' ? 'spectators' : 'developers',
}));

function seed(gamePhase = 'battle', me = 'p1') {
  useGameState.setState({
    currentPlayer: players.find((p) => p.id === me) as any,
    currentLobby: { id: 'L1', gameMode: 'simple', gamePhase, players } as any,
  });
}

const setPhase = (gamePhase: string) => act(() => seed(gamePhase));
const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

let ids = 0;
function thrown(extra: Record<string, unknown> = {}) {
  const data = {
    throwId: `t${++ids}`,
    fromId: 'p1',
    targetId: 'p2',
    throwableId: 'tomato' as const,
    outcome: 'hit' as const,
    ...extra,
  };
  act(() => useThrowStore.getState().receiveThrown(data as any));
  return data.throwId as string;
}
const missed = (targetId = 'p2') =>
  act(() => useThrowStore.getState().receiveMissed({ targetId, throwableId: 'pie' }));

const boxOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-player-id="${id}"] [data-testid="seat-avatar-box"]`)!;
const contentOf = (id: string) =>
  boxOf(id).querySelector<HTMLElement>('[data-testid="seat-avatar-content"]')!;
const splats = (id: string) =>
  Array.from(boxOf(id).querySelectorAll<HTMLElement>('[data-testid="throw-splat"]'));
const marks = (id: string) =>
  Array.from(boxOf(id).querySelectorAll<HTMLElement>('[data-testid="throw-mark"]'));
const all = (testId: string) =>
  Array.from(document.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`));
const entry = (throwId: string) =>
  useThrowStore.getState().entries.find((e) => e.throwId === throwId)!;

/** Every element.animate call. happy-dom's own rejects a promise on cancel. */
let calls: Array<{
  el: Element;
  frames: Array<{ transform: string }>;
  options: unknown;
  cancel: ReturnType<typeof vi.fn>;
}>;

beforeEach(() => {
  calls = [];
  vi.spyOn(HTMLElement.prototype, 'animate').mockImplementation(function (
    this: HTMLElement,
    frames: unknown,
    options: unknown,
  ) {
    const cancel = vi.fn();
    calls.push({ el: this, frames: frames as Array<{ transform: string }>, options, cancel });
    return { cancel } as any;
  });
  vi.useFakeTimers();
  motionPrefs.reduced = false;
  useQuality.setState({ effectiveLevel: 'high', animations: 'full' });
  seed();
});
afterEach(() => {
  cleanup();
  useThrowStore.getState().reset();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('ThrowLayer mount', () => {
  it('is an overlay that is hidden from readers and ignores the pointer', () => {
    const { getByTestId } = render(<Table />);
    const layer = getByTestId('throw-layer');
    expect(layer.getAttribute('aria-hidden')).toBe('true');
    for (const name of ['absolute', 'inset-0', '!mt-0', 'z-10', 'overflow-hidden', 'pointer-events-none']) {
      expect(layer.classList.contains(name)).toBe(true);
    }
  });

  it('sets the store active, resets it on unmount and shows no old splats again', () => {
    const first = render(<Table />);
    expect(useThrowStore.getState().active).toBe(true);
    thrown();
    advance(650);
    expect(all('throw-splat')).toHaveLength(1);
    first.unmount();
    expect(useThrowStore.getState().active).toBe(false);
    expect(useThrowStore.getState().entries).toHaveLength(0);
    render(<Table />);
    expect(all('throw-splat')).toHaveLength(0);
  });
});

describe('ThrowLayer splats and marks', () => {
  it("puts the item's splat in the target's avatar box and removes it after 4000 ms", () => {
    render(<Table />);
    thrown();
    advance(650);
    expect(splats('p2')).toHaveLength(1);
    expect(all('throw-splat')).toHaveLength(1);
    expect(splats('p2')[0].style.pointerEvents).toBe('none');
    advance(3999);
    expect(splats('p2')).toHaveLength(1);
    advance(1);
    expect(splats('p2')).toHaveLength(0);
  });

  it('pops in, then fades over the last second', () => {
    render(<Table />);
    thrown();
    advance(650);
    const splat = splats('p2')[0];
    expect(JSON.parse(splat.dataset.initial!)).toEqual({ scale: 0.5, opacity: 1 });
    expect(JSON.parse(splat.dataset.animate!)).toEqual({ scale: 1, opacity: 1 });
    expect(JSON.parse(splat.dataset.transition!).scale.duration).toBe(0.08);
    advance(3000);
    expect(JSON.parse(splat.dataset.animate!)).toEqual({ scale: 1, opacity: 0 });
    expect(JSON.parse(splat.dataset.transition!).opacity.duration).toBe(1);
  });

  it("keeps two splats on one avatar, newest on top, each at its own entry's spot", () => {
    render(<Table />);
    const first = thrown();
    advance(100);
    const second = thrown({ throwableId: 'pie' });
    advance(650);
    const drawn = splats('p2');
    expect(drawn.map((s) => s.dataset.throwId)).toEqual([first, second]);
    drawn.forEach((s) => {
      const { spot } = entry(s.dataset.throwId!);
      const { dx, dy } = splatJitter(s.dataset.throwId!);
      const free = 48 - THROW_SIZES.wide.splat;
      expect(parseFloat(s.style.left)).toBeCloseTo(SPLAT_SPOTS[spot].x * free + dx);
      expect(parseFloat(s.style.top)).toBeCloseTo(SPLAT_SPOTS[spot].y * free + dy);
    });
    expect(entry(first).spot).not.toBe(entry(second).spot);
  });

  it('shows the block mark for 900 ms and no splat', () => {
    render(<Table />);
    thrown({ outcome: 'blocked', blockerClass: 'warrior' });
    advance(520);
    expect(marks('p2').map((m) => m.dataset.mark)).toEqual(['block']);
    expect(all('throw-splat')).toHaveLength(0);
    advance(899);
    expect(marks('p2')).toHaveLength(1);
    advance(1);
    expect(marks('p2')).toHaveLength(0);
  });

  it('keeps the block mark small and in the corner behind the character', () => {
    render(<Table />);
    const towards = (from: string, to: string) => {
      thrown({ fromId: from, targetId: to, outcome: 'blocked', blockerClass: 'warrior' });
      advance(520);
      const [mark] = marks(to);
      const move = boxOf(to).querySelector('[data-testid="throw-move"] [data-part="pose"]')!;
      return { mark, throwerOnLeft: move.getAttribute('data-mirrored') === 'true' };
    };
    for (const [from, to] of [['p1', 'p2'], ['p2', 'p1']]) {
      const { mark, throwerOnLeft } = towards(from, to);
      expect(mark.style[throwerOnLeft ? 'right' : 'left']).toMatch(/^0(px)?$/);
      expect(mark.style[throwerOnLeft ? 'left' : 'right']).toBe('');
      expect(mark.querySelector('svg')!.getAttribute('width')).toBe(String(THROW_SIZES.wide.badge));
      expect(THROW_SIZES.wide.badge).toBeLessThanOrEqual(48 / 3);
    }
    // The rogue steps into that corner, so its mark takes the other one.
    advance(900);
    const corner = (blockerClass: string) => {
      thrown({ outcome: 'blocked', blockerClass });
      advance(520);
      const { left } = marks('p2')[0].style;
      advance(900);
      return left === '' ? 'right' : 'left';
    };
    expect(corner('rogue')).not.toBe(corner('warrior'));
  });

  it('with reduced motion shows the splat at once with no animation', () => {
    motionPrefs.reduced = true;
    render(<Table />);
    thrown();
    const splat = splats('p2')[0];
    expect(splat.dataset.animate).toBeUndefined();
    expect(splat.style.transform).toBe('');
    expect(splat.style.opacity).toBe('');
    advance(4000);
    expect(splats('p2')).toHaveLength(0);
  });

  it('follows the in-app Animations choice too', () => {
    useQuality.setState({ animations: 'reduced' });
    render(<Table />);
    thrown();
    expect(splats('p2')[0].dataset.animate).toBeUndefined();
  });

  it('with reduced motion shows a miss mark on the target for 1500 ms', () => {
    motionPrefs.reduced = true;
    render(<Table />);
    missed();
    expect(marks('p2').map((m) => m.dataset.mark)).toEqual(['miss']);
    advance(1499);
    expect(marks('p2')).toHaveLength(1);
    advance(1);
    expect(marks('p2')).toHaveLength(0);
  });

  it('draws from the stage: over the flight cap a full-motion throw lands at once', () => {
    useQuality.setState({ effectiveLevel: 'low' });
    render(<Table />);
    for (let i = 0; i < 4; i++) thrown({ targetId: 'p3' });
    thrown();
    expect(splats('p2')).toHaveLength(1);
  });

  it('drops an entry whose target has no element', () => {
    render(<Table />);
    const id = thrown({ targetId: 's1' });
    expect(entry(id)).toBeUndefined();
    const odd = thrown({ targetId: '"] *, [x="' });
    expect(entry(odd)).toBeUndefined();
  });

  it('drops an entry when the target leaves the table', () => {
    const { rerender } = render(<Table />);
    const id = thrown();
    advance(650);
    rerender(<Table seats={SEATS.filter((s) => s.id !== 'p2')} />);
    act(() =>
      useGameState.setState({
        currentLobby: {
          ...useGameState.getState().currentLobby!,
          players: players.filter((p) => p.id !== 'p2') as any,
        },
      }),
    );
    expect(entry(id)).toBeUndefined();
    expect(all('throw-splat')).toHaveLength(0);
  });
});

describe('ThrowLayer resize', () => {
  let resize: () => void;
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resize = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('fits a splat to the avatar again when turning the phone changes its size', () => {
    render(<Table />);
    thrown();
    advance(650);
    expect(splats('p2')[0].style.width).toBe(`${THROW_SIZES.wide.splat}px`);
    // The same element, now 28px.
    boxOf('p2').dataset.rect = '200,300,28,28';
    act(() => resize());
    expect(splats('p2')).toHaveLength(1);
    expect(splats('p2')[0].style.width).toBe(`${THROW_SIZES.portrait.splat}px`);
  });
});

describe('ThrowLayer flip lock', () => {
  it('locks once on the change to discussion', () => {
    const lock = vi.spyOn(useThrowStore.getState(), 'lockForFlip');
    useThrowStore.setState({ lockForFlip: lock as any });
    render(<Table />);
    expect(lock).not.toHaveBeenCalled();
    setPhase('discussion');
    setPhase('discussion');
    expect(lock).toHaveBeenCalledTimes(1);
    lock.mockRestore();
  });

  it('does not lock when the table appears during a running discussion', () => {
    seed('discussion');
    render(<Table />);
    expect(useThrowStore.getState().flipLocked).toBe(false);
  });

  it('closes throwing for the length of the flip', () => {
    render(<Table />);
    setPhase('discussion');
    expect(useThrowStore.getState().flipLocked).toBe(true);
    advance(1500);
    expect(useThrowStore.getState().flipLocked).toBe(false);
  });
});

describe('ThrowLayer flight', () => {
  const ITEM = THROW_SIZES.wide.item;
  const P1 = { x: 124, y: 224 };
  const P2 = { x: 524, y: 224 };
  const items = () => all('throw-item');
  const animated = (el: HTMLElement) => ({
    initial: JSON.parse(el.dataset.initial!),
    animate: JSON.parse(el.dataset.animate!),
    transition: JSON.parse(el.dataset.transition!),
  });
  /** Where the item's centre is at keyframe i. */
  const centreAt = (el: HTMLElement, i: number) => {
    const { animate } = animated(el);
    return { x: animate.x[i] + ITEM / 2, y: animate.y[i] + ITEM / 2 };
  };

  const endOf = (el: HTMLElement) => {
    const { animate } = animated(el);
    return { x: animate.x.at(-1) + ITEM / 2, y: animate.y.at(-1) + ITEM / 2 };
  };

  it("arcs from the thrower's avatar over the apex and is removed at 650 ms", () => {
    const { getByTestId } = render(<Table />);
    const id = thrown();
    expect(items()).toHaveLength(1);
    expect(getByTestId('throw-layer').contains(items()[0])).toBe(true);
    const { initial, animate, transition } = animated(items()[0]);
    expect(initial.x + ITEM / 2).toBe(P1.x);
    expect(initial.y + ITEM / 2).toBe(P1.y);
    const { spot } = entry(id);
    const splat = THROW_SIZES.wide.splat;
    const { dx, dy } = splatJitter(id);
    const end = {
      x: 500 + SPLAT_SPOTS[spot].x * (48 - splat) + dx + splat / 2,
      y: 200 + SPLAT_SPOTS[spot].y * (48 - splat) + dy + splat / 2,
    };
    expect(endOf(items()[0]).x).toBeCloseTo(end.x);
    expect(endOf(items()[0]).y).toBeCloseTo(end.y);
    expect(animate.y[1] + ITEM / 2).toBeCloseTo(flightPath(P1, end, LAYER, ITEM).apex.y);
    expect(transition.x).toEqual({ duration: 0.65, ease: 'linear' });
    expect(transition.y).toEqual({ duration: 0.65, times: [0, 0.5, 1], ease: ['easeOut', 'easeIn'] });
    expect(animate.rotate).toEqual([0, 360]);
    advance(649);
    expect(items()).toHaveLength(1);
    advance(1);
    expect(items()).toHaveLength(0);
  });

  it('ends a hit exactly where its splat is drawn', () => {
    render(<Table />);
    thrown();
    const end = endOf(items()[0]);
    advance(650);
    const splat = splats('p2')[0];
    const size = THROW_SIZES.wide.splat;
    expect(500 + parseFloat(splat.style.left) + size / 2).toBeCloseTo(end.x);
    expect(200 + parseFloat(splat.style.top) + size / 2).toBeCloseTo(end.y);
  });

  it('spins the other way going left', () => {
    render(<Table />);
    thrown({ fromId: 'p2', targetId: 'p1' });
    expect(animated(items()[0]).animate.rotate).toEqual([0, -360]);
  });

  it("stops a blocked item short of the target after 520 ms", () => {
    render(<Table />);
    thrown({ outcome: 'blocked' });
    const stop = stopPoint(P2, P1, THROW_SIZES.wide.stopPx);
    expect(endOf(items()[0])).toEqual(stop);
    expect(animated(items()[0]).transition.x.duration).toBe(0.52);
    advance(519);
    expect(items()).toHaveLength(1);
    advance(1);
    expect(items()).toHaveLength(0);
  });

  it("starts a spectator's throw at their bench sprite", () => {
    render(<Table bench={[{ id: 's1', rect: '40,300,80,80' }]} />);
    thrown({ fromId: 's1' });
    const { initial } = animated(items()[0]);
    expect({ x: initial.x + ITEM / 2, y: initial.y + ITEM / 2 }).toEqual({ x: 80, y: 340 });
  });

  it('starts an unknown thrower at the bottom centre of the layer', () => {
    render(<Table />);
    thrown({ fromId: 'nobody' });
    const { initial } = animated(items()[0]);
    expect({ x: initial.x + ITEM / 2, y: initial.y + ITEM / 2 }).toEqual({
      x: 400,
      y: 400 - ITEM / 2,
    });
  });

  it('sails a miss over the target and off the nearer side, fading at the end', () => {
    render(<Table />);
    missed();
    expect(items()).toHaveLength(1);
    const flight = animated(items()[0]);
    const pass = centreAt(items()[0], 1);
    const end = centreAt(items()[0], 2);
    expect(centreAt(items()[0], 0)).toEqual(P1);
    expect(pass).toEqual({ x: P2.x, y: 200 - 12 - ITEM / 2 });
    // p2 is right of the middle, so the item leaves on the right.
    expect(end).toEqual({ x: 800 + ITEM, y: pass.y + 24 });
    expect(flight.transition.x).toEqual({ duration: 0.9, times: [0, 0.7, 1], ease: 'linear' });
    expect(flight.transition.y.ease).toEqual(['easeOut', 'easeIn']);
    expect(flight.animate.opacity).toEqual([1, 1, 0]);
    expect(flight.transition.opacity.times[1]).toBeCloseTo(700 / 900);
    expect(splats('p2')).toHaveLength(0);
    expect(marks('p2')).toHaveLength(0);
    advance(900);
    expect(items()).toHaveLength(0);
    expect(splats('p2')).toHaveLength(0);
    expect(marks('p2')).toHaveLength(0);
    expect(calls).toHaveLength(0);
  });
});

describe('ThrowLayer wobble', () => {
  const angles = (frames: Array<{ transform: string }>) => frames.map((f) => f.transform);
  const degrees = (...list: number[]) => list.map((d) => `rotate(${d}deg)`);

  // The box clips, so it stays put: a turning box dips into the nameplate.
  it("wobbles only what is inside the target's avatar box when the hit lands", () => {
    render(<Table />);
    thrown();
    expect(calls).toHaveLength(0);
    advance(650);
    expect(calls).toHaveLength(1);
    expect(calls[0].el).toBe(contentOf('p2'));
    expect(splats('p2')[0].parentElement).toBe(contentOf('p2'));
    expect(angles(calls[0].frames)).toEqual(degrees(0, -6, 5, -3, 0));
    expect(calls[0].options).toEqual({ duration: 300 });
    expect(contentOf('p2').style.transformOrigin).toBe('50% 100%');
    expect(boxOf('p2').style.transform).toBe('');
  });

  it('uses smaller angles on a compact avatar', () => {
    render(<Table seats={SEATS.map((s) => ({ ...s, rect: s.rect.replace('48,48', '40,40') }))} />);
    thrown();
    advance(650);
    expect(angles(calls[0].frames)).toEqual(degrees(0, -3, 2, -1, 0));
  });

  it('restarts on a second hit', () => {
    render(<Table />);
    thrown();
    advance(100);
    thrown();
    advance(550);
    expect(calls).toHaveLength(1);
    expect(calls[0].cancel).not.toHaveBeenCalled();
    advance(100);
    expect(calls).toHaveLength(2);
    expect(calls[0].cancel).toHaveBeenCalledTimes(1);
  });

  it('does not wobble for a block', () => {
    render(<Table />);
    thrown({ outcome: 'blocked' });
    advance(520);
    expect(calls).toHaveLength(0);
  });

  it('on Low with Full animations keeps flight and splat, without spin or wobble', () => {
    useQuality.setState({ effectiveLevel: 'low' });
    render(<Table />);
    thrown();
    const item = all('throw-item')[0];
    expect(JSON.parse(item.dataset.animate!).rotate).toBeUndefined();
    advance(650);
    expect(splats('p2')).toHaveLength(1);
    expect(calls).toHaveLength(0);
  });

  it('with reduced motion never draws an item or calls animate', () => {
    motionPrefs.reduced = true;
    render(<Table />);
    thrown();
    expect(all('throw-item')).toHaveLength(0);
    thrown({ outcome: 'blocked' });
    expect(all('throw-item')).toHaveLength(0);
    missed();
    expect(all('throw-item')).toHaveLength(0);
    advance(5000);
    expect(calls).toHaveLength(0);
  });
});

describe('ThrowLayer class moves', () => {
  const moves = () => all('throw-move');
  const spriteOf = (id: string) =>
    boxOf(id).querySelector<HTMLElement>('[data-testid="seat-avatar-sprite"]')!;
  const block = (extra: Record<string, unknown> = {}) =>
    thrown({ outcome: 'blocked', blockerClass: 'warrior', ...extra });
  const part = (id: string, name: string) =>
    boxOf(id).querySelector<HTMLElement>(`[data-part="${name}"]`)!;
  const hidden = () =>
    SEATS.filter((s) => spriteOf(s.id)?.style.visibility === 'hidden').map((s) => s.id);
  const setTeam = (id: string, team: string) =>
    useGameState.setState({
      currentLobby: {
        ...useGameState.getState().currentLobby!,
        players: players.map((p) => (p.id === id ? { ...p, team } : p)) as any,
      },
    });

  it("plays one move in the target's box when the block arrives, then gives the sprite back", () => {
    render(<Table />);
    block();
    expect(moves()).toHaveLength(0);
    advance(520);
    expect(moves()).toHaveLength(1);
    expect(boxOf('p2').contains(moves()[0])).toBe(true);
    expect(marks('p2')).toHaveLength(1);
    expect(hidden()).toEqual(['p2']);
    advance(700);
    expect(moves()).toHaveLength(0);
    expect(hidden()).toEqual([]);
    expect(marks('p2')).toHaveLength(1);
  });

  it('with reduced motion holds the still for 900 ms', () => {
    motionPrefs.reduced = true;
    render(<Table />);
    block();
    advance(899);
    expect(moves()).toHaveLength(1);
    expect(hidden()).toEqual(['p2']);
    advance(1);
    expect(moves()).toHaveLength(0);
    expect(hidden()).toEqual([]);
  });

  it('shows only the mark when the class is missing', () => {
    render(<Table />);
    block({ blockerClass: undefined });
    advance(520);
    expect(moves()).toHaveLength(0);
    expect(marks('p2')).toHaveLength(1);
    expect(hidden()).toEqual([]);
  });

  it('restarts on a second block and restores the sprite at the end', () => {
    render(<Table />);
    block();
    advance(520 + 200);
    block();
    advance(520);
    expect(moves()).toHaveLength(1);
    advance(699);
    expect(hidden()).toEqual(['p2']);
    advance(1);
    expect(hidden()).toEqual([]);
  });

  it('keeps two targets apart and leaves both sprites showing', () => {
    render(<Table />);
    block();
    block({ targetId: 'p3', blockerClass: 'monk' });
    advance(520);
    expect(moves()).toHaveLength(2);
    expect(hidden()).toEqual(['p2', 'p3']);
    advance(700);
    expect(hidden()).toEqual([]);
  });

  it('gives the sprite back when the layer unmounts mid-move', () => {
    const { rerender } = render(<Table />);
    block();
    advance(520);
    const sprite = spriteOf('p2');
    rerender(<div />);
    expect(sprite.style.visibility).toBe('');
  });

  it('gives the sprite back when the target leaves mid-move', () => {
    const { rerender } = render(<Table />);
    block();
    advance(520);
    const sprite = spriteOf('p2');
    rerender(<Table seats={SEATS.filter((s) => s.id !== 'p2')} />);
    act(() =>
      useGameState.setState({
        currentLobby: {
          ...useGameState.getState().currentLobby!,
          players: players.filter((p) => p.id !== 'p2') as any,
        },
      }),
    );
    expect(sprite.style.visibility).toBe('');
    expect(moves()).toHaveLength(0);
  });

  it("takes the thrower's side from the two avatars", () => {
    render(<Table />);
    block({ fromId: 'p1' });
    advance(520);
    // p1 is left of p2; the warrior faces right, so it is mirrored.
    expect(part('p2', 'pose').dataset.mirrored).toBe('true');
    advance(900);
    block({ fromId: 'p2', targetId: 'p1' });
    advance(520);
    expect(part('p1', 'pose').dataset.mirrored).toBe('false');
  });

  it.each([
    ['developers', 'false'],
    ['qa', 'true'],
  ])("counts a thrower straight below a %s target as on the card's side", (team, mirrored) => {
    render(<Table seats={[...SEATS, { id: 's1', rect: '310,300,48,48' }]} />);
    act(() => setTeam('p3', team));
    block({ fromId: 's1', targetId: 'p3' });
    advance(520);
    expect(part('p3', 'pose').dataset.mirrored).toBe(mirrored);
  });
});

describe('ThrowLayer class move items', () => {
  const block = (blockerClass: string, extra: Record<string, unknown> = {}) =>
    thrown({ outcome: 'blocked', blockerClass, ...extra });
  const bobs = () => all('throw-bob');

  it("draws the item in the box where the layer's item stopped", () => {
    render(<Table />);
    block('warrior', { fromId: 'p3' });
    const flight = all('throw-item')[0];
    const { x, y } = JSON.parse(flight.dataset.animate!);
    advance(520);
    expect(all('throw-item')).toHaveLength(0);
    const item = boxOf('p2').querySelector<HTMLElement>('[data-part="item"]')!;
    // p2's box starts at 500,200.
    expect(500 + parseFloat(item.style.left)).toBeCloseTo(x.at(-1));
    expect(200 + parseFloat(item.style.top)).toBeCloseTo(y.at(-1));
  });

  it("bobs the item twice on its way to a bard, and no one else", () => {
    render(<Table />);
    block('bard');
    expect(JSON.parse(bobs()[0].dataset.animate!)).toEqual({ y: [0, -6, 0, -6, 0] });
    expect(JSON.parse(bobs()[0].dataset.transition!).duration).toBe(0.52);
    expect(bobs()[0].contains(all('throw-item')[0])).toBe(true);
    advance(2000);
    for (const other of ['warrior', 'rogue']) {
      block(other);
      expect(bobs()).toHaveLength(0);
      advance(2000);
    }
    thrown();
    expect(bobs()).toHaveLength(0);
  });
});
