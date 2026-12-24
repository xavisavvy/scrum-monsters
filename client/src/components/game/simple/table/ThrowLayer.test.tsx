import { render, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { useQuality } from '@/lib/settings/qualitySettings';
import { ThrowLayer, type MeasureRect } from './ThrowLayer';
import { useThrowStore } from './throwStore';
import { SPLAT_SPOTS, splatJitter } from './throwMotion';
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
            <span data-testid="seat-avatar-sprite" />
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
const splats = (id: string) =>
  Array.from(boxOf(id).querySelectorAll<HTMLElement>('[data-testid="throw-splat"]'));
const marks = (id: string) =>
  Array.from(boxOf(id).querySelectorAll<HTMLElement>('[data-testid="throw-mark"]'));
const all = (testId: string) =>
  Array.from(document.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`));
const entry = (throwId: string) =>
  useThrowStore.getState().entries.find((e) => e.throwId === throwId)!;

beforeEach(() => {
  vi.useFakeTimers();
  motionPrefs.reduced = false;
  useQuality.setState({ effectiveLevel: 'high', animations: 'full' });
  seed();
});
afterEach(() => {
  cleanup();
  useThrowStore.getState().reset();
  vi.useRealTimers();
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
