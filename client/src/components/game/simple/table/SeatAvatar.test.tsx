import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/components/game/SpriteRenderer', () => ({
  SpriteRenderer: ({ avatarClass, animation }: any) => (
    <div data-testid="sprite" data-avatar={avatarClass} data-anim={animation} />
  ),
}));
vi.mock('framer-motion', async (orig) => ({
  ...(await orig<typeof import('framer-motion')>()),
  motion: new Proxy(
    {},
    {
      get: (_t, tag: string) =>
        ({ initial, animate, exit, transition, onAnimationStart, onAnimationComplete, ...rest }: any) => {
          const Tag = tag as any;
          return <Tag {...rest} />;
        },
    },
  ),
}));

import { SeatAvatar } from './SeatAvatar';
import { SeatCard } from './SeatCard';

const outer = () => screen.getByTestId('seat-avatar');

describe('SeatAvatar', () => {
  it('draws the hero at the given size, scaled from its top left corner', () => {
    render(<SeatAvatar avatarClass="paladin" px={32} />);
    const box = screen.getByTestId('seat-avatar-box');
    expect(box.style.width).toBe('32px');
    expect(box.style.height).toBe('32px');
    expect(box.className.split(' ')).toContain('overflow-hidden');
    const sprite = screen.getByTestId('seat-avatar-sprite');
    expect(sprite.style.width).toBe('60px');
    expect(sprite.style.height).toBe('60px');
    expect(sprite.style.transform).toBe(`scale(${32 / 60})`);
    expect(sprite.style.transformOrigin).toBe('top left');
    expect(screen.getByTestId('sprite').dataset.avatar).toBe('paladin');
    expect(screen.getByTestId('sprite').dataset.anim).toBe('idle');
  });

  it('keeps the nesting the throw layer draws into', () => {
    render(<SeatAvatar avatarClass="paladin" px={32} />);
    const box = screen.getByTestId('seat-avatar-box');
    const content = screen.getByTestId('seat-avatar-content');
    expect(box.parentElement).toBe(outer());
    expect(content.parentElement).toBe(box);
    expect(screen.getByTestId('seat-avatar-sprite').parentElement).toBe(content);
  });

  it('outlines only the own seat, at the given offset', () => {
    const { rerender } = render(<SeatAvatar avatarClass="paladin" px={32} isSelf />);
    // happy-dom reorders the parts of the shorthand.
    expect(outer().style.outline.split(' ').sort()).toEqual(['#ffd700', '2px', 'solid']);
    expect(outer().style.outlineOffset).toBe('2px');
    rerender(<SeatAvatar avatarClass="paladin" px={32} isSelf outlineOffset={-2} />);
    expect(outer().style.outlineOffset).toBe('-2px');
    rerender(<SeatAvatar avatarClass="paladin" px={32} outlineOffset={-2} />);
    expect(outer().style.outline).toBe('');
    expect(outer().style.outlineOffset).toBe('');
  });

  it('dims the outer element only, and only when asked', () => {
    const { container, rerender } = render(<SeatAvatar avatarClass="paladin" px={32} dimmed />);
    expect(Array.from(container.querySelectorAll('.opacity-50'))).toEqual([outer()]);
    rerender(<SeatAvatar avatarClass="paladin" px={32} />);
    expect(container.querySelector('.opacity-50')).toBeNull();
  });

  it('pauses the bob', () => {
    const { rerender } = render(<SeatAvatar avatarClass="paladin" px={32} bobPaused />);
    expect(outer().className.split(' ')).toEqual(expect.arrayContaining(['seat-bob', 'seat-bob-off']));
    rerender(<SeatAvatar avatarClass="paladin" px={32} />);
    expect(outer().className).not.toContain('seat-bob-off');
  });

  it('passes a tap on', () => {
    const onClick = vi.fn();
    render(<SeatAvatar avatarClass="paladin" px={32} onClick={onClick} />);
    fireEvent.click(screen.getByTestId('sprite'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('SeatCard fill', () => {
  const card = (c: HTMLElement) => c.firstElementChild as HTMLElement;

  it.each(['empty', 'hidden', 'revealed'] as const)('%s takes the size of its wrapper', (state) => {
    const { container } = render(<SeatCard state={state} label="8" size="fill" />);
    expect(card(container).dataset.state).toBe(state);
    expect(card(container).className.split(' ')).toEqual(
      expect.arrayContaining(['w-full', 'h-full', 'text-xs', 'font-bold']),
    );
    expect(card(container).textContent).toBe(state === 'revealed' ? '8' : '');
  });

  it('puts the label of a hidden card nowhere in the DOM', () => {
    const { container } = render(<SeatCard state="hidden" label="secret-8" size="fill" />);
    expect(container.innerHTML).not.toContain('secret-8');
  });

  it('flips on the reveal and again when the label changes', () => {
    const { container, rerender } = render(<SeatCard state="hidden" size="fill" />);
    expect(card(container).dataset.flips).toBe('0');
    rerender(<SeatCard state="revealed" label="5" size="fill" />);
    expect(card(container).dataset.flips).toBe('1');
    rerender(<SeatCard state="revealed" label="8" size="fill" />);
    expect(card(container).dataset.flips).toBe('2');
    expect(card(container).textContent).toBe('8');
  });

  it.each([
    ['md', 'w-10 h-14 text-xl font-bold'],
    ['sm', 'w-8 h-11 text-xs font-bold'],
  ] as const)('%s keeps its classes', (size, dims) => {
    const { container } = render(<SeatCard state="hidden" size={size} />);
    expect(card(container).className).toBe(`${dims} relative`);
  });
});
