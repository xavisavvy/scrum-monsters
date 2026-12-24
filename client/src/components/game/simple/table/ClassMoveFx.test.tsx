import { render, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { AvatarClass } from '@shared/gameEvents';
import type { ThrowableId } from '@shared/throwableTypes';
import { ClassMoveFx, type ClassMoveFxProps } from './ClassMoveFx';
import { CLASS_MOVES } from './classMoves';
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

  it('renders all ten classes and the four pairs', () => {
    const cases = [...CLASSES.flatMap((c) => ITEMS.map((i) => [c, i] as const)), ...PAIRS];
    for (const [blocker, item] of cases) {
      for (const reduced of [false, true]) {
        render(<Box blocker={blocker} item={item} reduced={reduced} />);
        expect(moves()).toHaveLength(1);
        cleanup();
      }
    }
  });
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
