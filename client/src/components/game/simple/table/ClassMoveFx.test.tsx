import { render, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { AvatarClass } from '@shared/gameEvents';
import type { ThrowableId } from '@shared/throwableTypes';
import { ClassMoveFx, type ClassMoveFxProps } from './ClassMoveFx';
import { CLASS_MOVES, type ItemFate } from './classMoves';
import { THROW_TIMING } from './throwStore';

// motion.div as a plain div that records what it was asked to animate.
vi.mock('framer-motion', () => ({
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

// No class uses the claw yet, so one test block borrows the wizard for it.
const claw = vi.hoisted(() => ({ on: false }));
vi.mock('./resolveMove', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./resolveMove')>();
  return {
    resolveMove: (...args: Parameters<typeof actual.resolveMove>) =>
      claw.on && args[0] === 'wizard'
        ? { cell: { row: 3, col: 2 }, faces: 'right', effect: 'claw', fate: 'toss' }
        : actual.resolveMove(...args),
  };
});

const CLASSES = Object.keys(CLASS_MOVES) as AvatarClass[];
const ITEMS: ThrowableId[] = ['tomato', 'pie', 'snowball', 'mug'];
const PAIRS: Array<[AvatarClass, ThrowableId]> = [
  ['monk', 'mug'],
  ['bard', 'pie'],
  ['sorcerer', 'snowball'],
  ['ranger', 'tomato'],
];

type Options = Partial<Omit<ClassMoveFxProps, 'entry'>> & {
  blocker?: AvatarClass;
  item?: ThrowableId;
  throwId?: string;
};

/** A 48px avatar box, the thrower on the right unless said otherwise. */
function Box({ blocker, item = 'tomato', throwId = 't1', ...rest }: Options) {
  const side = rest.side ?? 1;
  return (
    <span data-testid="seat-avatar-box">
      <span data-testid="seat-avatar-sprite" />
      <ClassMoveFx
        key={throwId}
        entry={{
          throwId,
          kind: 'blocked',
          stage: 'result',
          fromId: 'p1',
          targetId: 'p2',
          throwableId: item,
          blockerClass: blocker,
          fading: false,
          spot: 0,
        }}
        avatarPx={48}
        size="wide"
        side={side}
        stop={{ x: 24 + side * 12, y: 24 }}
        reduced={false}
        lowQuality={false}
        {...rest}
      />
    </span>
  );
}

const q = (selector: string) => document.querySelector<HTMLElement>(selector);
const moves = () => document.querySelectorAll('[data-testid="throw-move"]');
const part = (name: string) => q(`[data-part="${name}"]`);
const parts = () =>
  Array.from(document.querySelectorAll<HTMLElement>('[data-part]'), (el) => el.dataset.part);
const sprite = () => q('[data-testid="seat-avatar-sprite"]')!;
const cell = () => part('pose')!.firstElementChild as HTMLElement;
const tracks = (el: HTMLElement) => ({
  initial: JSON.parse(el.dataset.initial!),
  animate: JSON.parse(el.dataset.animate!),
  transition: JSON.parse(el.dataset.transition!),
});
/** The times of one property's keyframes, back in ms. */
const msOf = (el: HTMLElement, name: string): number[] =>
  tracks(el).transition[name].times.map((t: number) => Math.round(t * THROW_TIMING.blockMoveMs));
const flipped = (el: HTMLElement) => el.querySelector('svg')!.style.transform === 'scaleX(-1)';
const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  // Every test must leave the sprite showing.
  cleanup();
  vi.useRealTimers();
});

describe('ClassMoveFx pose', () => {
  it('shows the class cell, hides only the sprite wrapper and restores it at 700 ms', () => {
    render(<Box blocker="warrior" />);
    expect(moves()).toHaveLength(1);
    expect(cell().style.backgroundImage).toContain('/images/sprites/warrior.png');
    expect(cell().style.backgroundPosition).toBe(`${(2 * 100) / 3}% 100%`);
    expect(sprite().style.visibility).toBe('hidden');
    expect(q('[data-testid="seat-avatar-box"]')!.style.visibility).toBe('');
    advance(699);
    expect(sprite().style.visibility).toBe('hidden');
    advance(1);
    expect(moves()).toHaveLength(0);
    expect(sprite().style.visibility).toBe('');
  });

  it('restores the sprite when unmounted mid-move', () => {
    const { rerender } = render(<Box blocker="monk" />);
    const el = sprite();
    rerender(<span data-testid="seat-avatar-box" />);
    expect(el.style.visibility).toBe('');
  });

  it('restarts on a second block and still gives the sprite back', () => {
    const { rerender } = render(<Box blocker="monk" />);
    advance(500);
    rerender(<Box blocker="monk" throwId="t2" />);
    expect(moves()).toHaveLength(1);
    advance(699);
    expect(sprite().style.visibility).toBe('hidden');
    advance(1);
    expect(moves()).toHaveLength(0);
    expect(sprite().style.visibility).toBe('');
  });

  it.each(CLASSES)('%s is mirrored only for a thrower it does not face', (blocker) => {
    const { faces } = CLASS_MOVES[blocker];
    for (const side of [1, -1] as const) {
      render(<Box blocker={blocker} side={side} />);
      const away = faces === 'right' ? side < 0 : faces === 'left' && side > 0;
      expect(part('pose')!.dataset.mirrored).toBe(String(away));
      expect(cell().style.transform).toBe(away ? 'scaleX(-1)' : '');
      cleanup();
    }
  });

  it('leaves the sprite alone for a missing or unknown class', () => {
    for (const blocker of [undefined, 'artificer', 'constructor'] as unknown as AvatarClass[]) {
      render(<Box blocker={blocker} />);
      expect(moves()).toHaveLength(0);
      expect(sprite().style.visibility).toBe('');
      cleanup();
    }
  });

  // One test each: all of them in a single test ran past the time limit on a busy CI runner.
  it.each([...CLASSES.flatMap((c) => ITEMS.map((i) => [c, i] as const)), ...PAIRS])(
    'renders %s blocking %s, with and without reduced motion',
    (blocker, item) => {
      for (const reduced of [false, true]) {
        render(<Box blocker={blocker} item={item} reduced={reduced} />);
        expect(moves()).toHaveLength(1);
        cleanup();
      }
    },
  );
});

describe('ClassMoveFx effects', () => {
  const effect = () => part('effect')!;

  it('puts the shield out 4px towards the thrower and back, flipped on the left', () => {
    render(<Box blocker="warrior" />);
    expect(tracks(effect()).animate.x).toEqual([0, 4, 4, 0, 0]);
    expect(msOf(effect(), 'x')).toEqual([0, 100, 200, 300, 700]);
    expect(flipped(effect())).toBe(false);
    cleanup();
    render(<Box blocker="warrior" side={-1} />);
    expect(tracks(effect()).animate.x).toEqual([0, -4, -4, 0, 0]);
    expect(flipped(effect())).toBe(true);
  });

  it('blinks the holy shield in steps and never flips it', () => {
    render(<Box blocker="paladin" side={-1} />);
    expect(msOf(effect(), 'opacity')).toEqual([0, 200, 200, 300, 300, 500, 500, 700]);
    expect(tracks(effect()).animate.opacity).toEqual([1, 1, 0, 0, 1, 1, 0, 0]);
    expect(flipped(effect())).toBe(false);
  });

  it.each([
    ['oathbreaker', 'tomato', 500],
    ['sorcerer', 'tomato', 400],
    ['wizard', 'tomato', 400],
    ['monk', 'tomato', 250],
    ['monk', 'mug', 150],
    ['sorcerer', 'snowball', 200],
  ] as const)('%s with a %s shows its effect until %i ms', (blocker, item, until) => {
    render(<Box blocker={blocker} item={item} />);
    expect(msOf(effect(), 'opacity')).toEqual([0, until, until, 700]);
    expect(tracks(effect()).animate.opacity).toEqual([1, 1, 0, 0]);
  });

  it('draws fire and puff at the item and over it, small ones at two thirds', () => {
    render(<Box blocker="sorcerer" />);
    expect(effect().style.left).toBe(`${36 - 24}px`);
    expect(parts().indexOf('effect')).toBeGreaterThan(parts().indexOf('pose'));
    cleanup();
    render(<Box blocker="sorcerer" item="snowball" />);
    expect(effect().style.width).toBe('32px');
  });

  it("slides the rogue a sixth of the avatar away, faint only on the way, with the shadow where it stood", () => {
    render(<Box blocker="rogue" />);
    const pose = part('pose')!;
    expect(tracks(pose).animate.x).toEqual([0, -8, -8, 0, 0]);
    expect(msOf(pose, 'x')).toEqual([0, 200, 400, 600, 700]);
    expect(tracks(pose).animate.opacity).toEqual([0.4, 0.4, 1, 1]);
    expect(msOf(pose, 'opacity')).toEqual([0, 200, 200, 700]);
    expect(effect().style.left).toBe('0px');
    expect(effect().dataset.animate).toBeUndefined();
    // The shadow is drawn for the unmirrored pose, which faces left.
    expect(flipped(effect())).toBe(true);
    cleanup();
    render(<Box blocker="rogue" side={-1} />);
    expect(tracks(part('pose')!).animate.x).toEqual([0, 8, 8, 0, 0]);
    expect(flipped(effect())).toBe(false);
  });

  it('hides the wizard from 300 to 400 ms', () => {
    render(<Box blocker="wizard" />);
    const pose = part('pose')!;
    expect(msOf(pose, 'opacity')).toEqual([0, 300, 300, 400, 400, 700]);
    expect(tracks(pose).animate.opacity).toEqual([1, 1, 0, 0, 1, 1]);
  });

  it.each(CLASSES)('%s with reduced motion is a still pose and one still effect', (blocker) => {
    render(<Box blocker={blocker} reduced />);
    expect(parts().sort()).toEqual(['effect', 'pose']);
    expect(document.querySelectorAll('[data-animate]')).toHaveLength(0);
    for (const el of document.querySelectorAll<HTMLElement>('[data-part]')) {
      expect(el.style.transform).toBe('');
      expect(el.style.opacity).toBe('');
    }
    // It stays until the store removes the entry.
    advance(900);
    expect(moves()).toHaveLength(1);
    expect(sprite().style.visibility).toBe('hidden');
  });

  it.each(CLASSES)('%s on Low leaves out the effect art and keeps the pose', (blocker) => {
    render(<Box blocker={blocker} lowQuality />);
    expect(part('pose')).not.toBeNull();
    expect(part('effect')).toBeNull();
  });
});
// --- item fates ---

describe('ClassMoveFx item fates', () => {
  const item = () => part('item')!;
  const ends = (el: HTMLElement, name: string) => tracks(el).animate[name].at(-1);

  it('draws the item at the stop point, at its size, and takes it away at 700 ms', () => {
    render(<Box blocker="warrior" />);
    expect(item().style.left).toBe(`${36 - 12}px`);
    expect(item().style.top).toBe('12px');
    expect(item().style.width).toBe('24px');
    expect(tracks(item()).initial).toEqual({ x: 0, y: 0, opacity: 1 });
    expect(document.querySelector('[data-testid="throw-item"]')).toBeNull();
    advance(700);
    expect(item()).toBeNull();
  });

  it.each([1, -1] as const)('bounce: back towards the thrower (side %i) and down', (side) => {
    render(<Box blocker="monk" side={side} />);
    expect(ends(item(), 'x')).toBeCloseTo(side * 14.4);
    expect(ends(item(), 'y')).toBeCloseTo(9.6);
    expect(msOf(item(), 'opacity')).toEqual([0, 250, 400, 700]);
    expect(tracks(item()).transition.y.ease).toEqual(['easeOut', 'easeIn', 'linear']);
  });

  it('burn: swaps to ash at 200 ms, which drops and fades', () => {
    render(<Box blocker="oathbreaker" />);
    expect(msOf(item(), 'opacity')).toEqual([0, 200, 200, 700]);
    expect(tracks(item()).animate.opacity).toEqual([1, 1, 0, 0]);
    const ash = part('ash')!;
    expect(tracks(ash).initial.opacity).toBe(0);
    expect(tracks(ash).animate.opacity).toEqual([0, 0, 1, 1, 0]);
    expect(msOf(ash, 'opacity')).toEqual([0, 200, 200, 500, 700]);
    expect(ash.style.left).toBe(`${36 - 24}px`);
    expect(ends(ash, 'y')).toBeCloseTo(14.4);
  });

  it('light: rises and turns white at 200 ms', () => {
    render(<Box blocker="cleric" />);
    const white = part('item-white')!;
    expect(ends(item(), 'y')).toBeCloseTo(-14.4);
    expect(ends(white, 'y')).toBeCloseTo(-14.4);
    expect((white.firstElementChild as HTMLElement).style.filter).toContain('invert');
    expect(tracks(white).animate.opacity).toEqual([0, 0, 1, 1, 0]);
    expect(tracks(item()).animate.opacity).toEqual([1, 1, 0, 0]);
  });

  it.each([1, -1] as const)('slip: past the target, away from a thrower on side %i', (side) => {
    render(<Box blocker="rogue" side={side} />);
    const centre = 24 + side * 12 + ends(item(), 'x');
    expect(centre).toBe(side > 0 ? 0 : 48);
    expect(msOf(item(), 'x')).toEqual([0, 500, 700]);
    expect(msOf(item(), 'opacity')).toEqual([0, 300, 500, 700]);
  });

  it('stacks the rogue as shadow, item, then pose', () => {
    render(<Box blocker="rogue" />);
    expect(parts()).toEqual(['effect', 'item', 'pose']);
    for (const name of parts()) expect(part(name!)!.style.zIndex).toBe('0');
  });

  it('stacks everyone else as pose 0, then effect and item 2', () => {
    render(<Box blocker="warrior" />);
    expect(parts()).toEqual(['pose', 'effect', 'item']);
    expect(parts().map((name) => part(name!)!.style.zIndex)).toEqual(['0', '2', '2']);
    const root = document.querySelector<HTMLElement>('[data-testid="throw-move"]')!;
    expect(root.getAttribute('style')).toBeNull();
    expect(root.getAttribute('class')).toBeNull();
  });

  it.each([1, -1] as const)('pin: an arrow from the ranger to the item (side %i)', (side) => {
    render(<Box blocker="ranger" item="pie" side={side} />);
    const arrow = part('arrow')!;
    expect(part('effect')).toBeNull();
    expect(flipped(arrow)).toBe(side < 0);
    expect(arrow.style.left).toBe('0px');
    expect(tracks(arrow).animate.x).toEqual([0, side * 12, side * 12]);
    expect(msOf(arrow, 'x')).toEqual([0, 200, 700]);
    expect(tracks(arrow).animate.zIndex).toEqual([1, 1, 3, 3]);
    for (const el of [arrow, item()]) {
      expect(ends(el, 'y')).toBeCloseTo(14.4);
      expect(msOf(el, 'opacity')).toEqual([0, 500, 700]);
    }
  });

  it('keeps the arrow on Low, and shows it still with reduced motion', () => {
    render(<Box blocker="ranger" lowQuality />);
    expect(part('arrow')).not.toBeNull();
    cleanup();
    render(<Box blocker="ranger" reduced />);
    expect(parts().sort()).toEqual(['effect', 'pose']);
  });

  it('keeps ash and puddle on Low', () => {
    render(<Box blocker="sorcerer" lowQuality />);
    expect(part('ash')).not.toBeNull();
    cleanup();
    render(<Box blocker="sorcerer" item="snowball" lowQuality />);
    expect(part('puddle')).not.toBeNull();
  });

  it('ranger + tomato: two halves of the tomato part on the arrow', () => {
    render(<Box blocker="ranger" item="tomato" />);
    const halves = Array.from(document.querySelectorAll<HTMLElement>('[data-part="item-half"]'));
    expect(item()).toBeNull();
    expect(halves).toHaveLength(2);
    expect(halves.map((h) => (h.firstElementChild as HTMLElement).style.clipPath)).toEqual([
      'inset(0 50% 0 0)',
      'inset(0 0 0 50%)',
    ]);
    expect(halves[0].innerHTML.replace(/inset\([^)]*\)/, '')).toBe(
      halves[1].innerHTML.replace(/inset\([^)]*\)/, ''),
    );
    expect(ends(halves[0], 'x')).toBeCloseTo(-4.8);
    expect(ends(halves[1], 'x')).toBeCloseTo(4.8);
    expect(msOf(halves[0], 'x')).toEqual([0, 200, 200, 700]);
  });

  it.each([
    ['monk', 'mug', 1],
    ['monk', 'mug', -1],
    ['bard', 'pie', 1],
  ] as const)('%s + %s: to the mouth and two bites (side %i)', (blocker, thrown, side) => {
    render(<Box blocker={blocker} item={thrown} side={side} />);
    expect(36 - (side > 0 ? 0 : 24) + ends(item(), 'x')).toBeCloseTo(24);
    expect(24 + ends(item(), 'y')).toBeCloseTo(0.4 * 48);
    expect(tracks(item()).animate.scale).toEqual([1, 1, 0.6, 0.6, 0, 0]);
    expect(msOf(item(), 'scale')).toEqual([0, 250, 250, 450, 450, 700]);
    if (thrown === 'mug') {
      expect(ends(item(), 'rotate')).toBe(-90 * side);
      expect(msOf(item(), 'rotate')).toEqual([0, 150, 700]);
    } else {
      expect(tracks(item()).animate.rotate).toBeUndefined();
    }
  });

  it('sorcerer + snowball: a puddle on the floor of the box', () => {
    render(<Box blocker="sorcerer" item="snowball" />);
    const puddle = part('puddle')!;
    expect(parseFloat(puddle.style.top) + parseFloat(puddle.style.height)).toBe(48);
    expect(tracks(puddle).animate.opacity).toEqual([0, 0, 1, 1, 0]);
    expect(msOf(puddle, 'opacity')).toEqual([0, 200, 200, 500, 700]);
    expect(part('ash')).toBeNull();
  });

  it('gives every fate a piece to draw', () => {
    const seen = new Set<ItemFate>();
    for (const blocker of CLASSES) {
      for (const thrown of ITEMS) {
        render(<Box blocker={blocker} item={thrown} />);
        const root = document.querySelector<HTMLElement>('[data-testid="throw-move"]')!;
        seen.add(root.dataset.fate as ItemFate);
        expect(root.querySelector('[data-part^="item"]')).not.toBeNull();
        cleanup();
      }
    }
    expect([...seen].sort()).toEqual(
      ['bounce', 'burn', 'consume', 'light', 'pin', 'puddle', 'slip'],
    );
  });
});

// --- the claw (D-20), on a borrowed class ---

describe('ClassMoveFx claw and toss', () => {
  // The wizard also blinks its pose; only the claw and the item are asserted.
  const item = () => part('item')!;
  const effect = () => part('effect')!;

  beforeEach(() => void (claw.on = true));
  afterEach(() => void (claw.on = false));

  it.each([1, -1] as const)('the claw arrives in two steps, holds, lifts and retracts (side %i)', (side) => {
    render(<Box blocker="wizard" side={side} />);
    const { animate } = tracks(effect());
    // Centred on the stop point, so the offsets end at zero there.
    expect(effect().style.left).toBe(`${24 + side * 12 - 24}px`);
    expect(msOf(effect(), 'x')).toEqual([0, 100, 100, 200, 200, 500, 700]);
    const xs = [-24, -24, -12, -12, 0, 0, -14.4];
    animate.x.forEach((x: number, i: number) => expect(x).toBeCloseTo(side * xs[i]));
    expect(msOf(effect(), 'y')).toEqual([0, 100, 100, 200, 200, 300, 500, 700]);
    [-4.8, -4.8, -9.6, -9.6, 0, 0, -14.4, -14.4].forEach((y, i) =>
      expect(animate.y[i]).toBeCloseTo(y),
    );
    expect(msOf(effect(), 'opacity')).toEqual([0, 500, 700]);
    expect(animate.opacity).toEqual([1, 1, 0]);
    expect(flipped(effect())).toBe(side < 0);
    expect(part('pose')!.dataset.mirrored).toBe(String(side < 0));
  });

  it.each([1, -1] as const)('the item is held, lifted, then flung at the thrower (side %i)', (side) => {
    render(<Box blocker="wizard" side={side} />);
    const { animate } = tracks(item());
    expect(msOf(item(), 'x')).toEqual([0, 500, 700]);
    [0, 0, side * 14.4].forEach((x, i) => expect(animate.x[i]).toBeCloseTo(x));
    expect(msOf(item(), 'y')).toEqual([0, 300, 500, 700]);
    [0, 0, -14.4, -28.8].forEach((y, i) => expect(animate.y[i]).toBeCloseTo(y));
    expect(msOf(item(), 'opacity')).toEqual([0, 550, 700]);
    expect(animate.opacity).toEqual([1, 1, 0]);
  });

  it('springs from behind the sprite and closes over the item', () => {
    render(<Box blocker="wizard" />);
    expect(parts()).toEqual(['effect', 'pose', 'item']);
    expect(msOf(effect(), 'zIndex')).toEqual([0, 200, 200, 700]);
    expect(tracks(effect()).animate.zIndex).toEqual([0, 0, 3, 3]);
    expect(item().style.zIndex).toBe('2');
  });

  it('stays inside the box that clips the other effects', () => {
    render(<Box blocker="wizard" />);
    const root = q('[data-testid="throw-move"]')!;
    for (const el of [effect(), item()]) expect(el.parentElement).toBe(root);
  });

  it.each([1, -1] as const)('with reduced motion is one still claw (side %i)', (side) => {
    render(<Box blocker="wizard" side={side} reduced />);
    expect(parts().sort()).toEqual(['effect', 'pose']);
    expect(document.querySelectorAll('[data-animate]')).toHaveLength(0);
    expect(effect().style.left).toBe(`${24 + side * 12 - 24}px`);
    expect(effect().style.top).toBe('0px');
    expect(effect().style.zIndex).toBe('2');
    expect(flipped(effect())).toBe(side < 0);
    // The store takes the entry away with the shield mark.
    expect(THROW_TIMING.markMs).toBe(900);
    advance(THROW_TIMING.markMs);
    expect(moves()).toHaveLength(1);
  });

  it.each([1, -1] as const)('keeps the claw on Low quality (side %i)', (side) => {
    render(<Box blocker="wizard" side={side} lowQuality />);
    expect(effect()).not.toBeNull();
    expect(msOf(effect(), 'x')).toEqual([0, 100, 100, 200, 200, 500, 700]);
    expect(item()).not.toBeNull();
  });
});
