import { render } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

const reducedMock = vi.hoisted(() => ({ value: false }));
vi.mock('framer-motion', async (orig) => ({
  ...(await orig<typeof import('framer-motion')>()),
  useReducedMotion: () => reducedMock.value,
  motion: new Proxy(
    {},
    {
      get: (_t, tag: string) =>
        ({ initial, animate, exit, transition, whileHover, whileTap, layout, onAnimationStart, onAnimationComplete, ...rest }: any) => {
          const Tag = tag as any;
          return <Tag {...rest} />;
        },
    },
  ),
}));

import { SeatCard } from './SeatCard';
import fs from 'node:fs';
import path from 'node:path';

describe('SeatCard', () => {
  it('empty renders a dashed slot with no text', () => {
    const { container } = render(<SeatCard state="empty" size="md" />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.getAttribute('data-state')).toBe('empty');
    expect(el.className).toContain('border-dashed');
    expect(el.textContent).toBe('');
  });

  it('hidden never renders the label', () => {
    const { container } = render(<SeatCard state="hidden" label="8" size="md" />);
    expect(container.firstElementChild!.getAttribute('data-state')).toBe('hidden');
    expect(container.textContent).not.toContain('8');
  });

  it.each(['8', '☕', '?'])('revealed shows %s', (l) => {
    const { container } = render(<SeatCard state="revealed" label={l} size="md" />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.getAttribute('data-state')).toBe('revealed');
    expect(el.textContent).toBe(l);
    expect(el.getAttribute('aria-hidden')).toBe('true');
  });

  it('size controls slot dimensions', () => {
    const sm = render(<SeatCard state="empty" size="sm" />).container.firstElementChild!;
    expect(sm.className).toContain('w-8');
    expect(sm.className).toContain('text-xs');
    const md = render(<SeatCard state="empty" size="md" />).container.firstElementChild!;
    expect(md.className).toContain('w-10');
    expect(md.className).toContain('text-xl');
  });

  it('re-flips when the revealed label changes', () => {
    const { container, rerender } = render(<SeatCard state="revealed" label="5" size="md" />);
    expect(container.firstElementChild!.getAttribute('data-flips')).toBe('1');
    rerender(<SeatCard state="revealed" label="8" size="md" />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.textContent).toBe('8');
    expect(el.getAttribute('data-flips')).toBe('2');
  });

  it('hidden -> revealed counts the first flip', () => {
    const { container, rerender } = render(<SeatCard state="hidden" size="md" />);
    expect(container.firstElementChild!.getAttribute('data-flips')).toBe('0');
    rerender(<SeatCard state="revealed" label="3" size="md" />);
    expect(container.firstElementChild!.getAttribute('data-flips')).toBe('1');
  });

  it('reduced motion matches props instantly with no will-change', () => {
    reducedMock.value = true;
    const { container } = render(<SeatCard state="revealed" label="13" size="md" />);
    expect(container.firstElementChild!.getAttribute('data-state')).toBe('revealed');
    expect(container.innerHTML).not.toContain('will-change');
    reducedMock.value = false;
  });

  it('table.css defines the bob and disables it for reduced motion', () => {
    const css = fs.readFileSync(path.resolve(__dirname, 'table.css'), 'utf8');
    expect(css).toContain('@keyframes seat-bob');
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain('seat-bob-paused');
  });
});
