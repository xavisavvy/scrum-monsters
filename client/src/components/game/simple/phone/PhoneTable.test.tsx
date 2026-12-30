import type { ComponentProps } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MoreSeat, type MoreSeatProps } from './MoreSeat';
import { PhoneSeat, type PhoneSeatProps } from './PhoneSeat';

vi.mock('@/components/game/SpriteRenderer', () => ({ SpriteRenderer: () => null }));
// The real card, with the delay it was given beside it.
vi.mock('../table/SeatCard', async (importActual) => {
  const { SeatCard } = await importActual<typeof import('../table/SeatCard')>();
  return {
    SeatCard: (props: ComponentProps<typeof SeatCard>) => (
      <span data-testid="card" data-delay={props.flipDelayMs} data-size={props.size}>
        <SeatCard {...props} />
      </span>
    ),
  };
});

/** Not on any scale and in no id, size or count, so a leak cannot hide. */
const SECRET = 7777;

const cardOf = (el: HTMLElement) => el.querySelector<HTMLElement>('[data-flips]')!;

describe('PhoneSeat', () => {
  const props = (extra: Partial<PhoneSeatProps> = {}): PhoneSeatProps => ({
    playerId: 'mia',
    name: 'Mia',
    team: 'developers',
    avatarClass: 'wizard',
    isSelf: false,
    isOffline: false,
    dimmed: false,
    revealed: false,
    hasVoted: true,
    wideCard: false,
    flipDelayMs: 0,
    shape: 'rows',
    side: 'left',
    x: 10,
    y: 20,
    width: 180,
    height: 45,
    bobPaused: false,
    onOpen: vi.fn(),
    ...extra,
  });
  const draw = (extra: Partial<PhoneSeatProps> = {}) => {
    const all = props(extra);
    const view = render(<PhoneSeat {...all} />);
    return { ...view, all, button: screen.getByTestId('phone-seat') };
  };

  it('is one button of its box, without a button inside', () => {
    const { button, container } = draw();
    expect(container.querySelectorAll('button')).toHaveLength(1);
    expect(button.dataset).toMatchObject({ playerId: 'mia', shape: 'rows' });
    expect(button.style).toMatchObject({
      width: '180px', height: '45px', transform: 'translate(10px, 20px)',
    });
  });

  it.each(['seat-avatar', 'seat-name', 'seat-card-slot'])('opens the player once on a tap on %s', (id) => {
    const { button, all } = draw();
    fireEvent.click(within(button).getByTestId(id));
    expect(all.onOpen).toHaveBeenCalledTimes(1);
    expect(all.onOpen).toHaveBeenCalledWith('mia');
  });

  it('has focus before the panel opens', () => {
    let focused: Element | null = null;
    const { button } = draw({ onOpen: () => { focused = document.activeElement; } });
    fireEvent.click(button);
    expect(focused).toBe(button);
  });

  it.each<[string, Partial<PhoneSeatProps>]>([
    ['Mia, Developer, has voted', {}],
    ['Mia, QA, has not voted', { team: 'qa', hasVoted: false }],
    ['Mia, Developer, has voted, offline', { isOffline: true }],
    ['Mia, Developer, has voted, host, your seat', { role: 'host', isSelf: true }],
    ['Mia, Developer, has voted, co-host', { role: 'co-host' }],
    ['Mia, Developer, voted 8', { revealed: true, voteLabel: '8' }],
    ['Mia, Developer, no vote', { revealed: true, hasVoted: false }],
    ['Mia, Developer, needs a break', { revealed: true, voteLabel: '☕' }],
    ['Bartholomew Longfellow the Third, Developer, has voted', { name: 'Bartholomew Longfellow the Third' }],
  ])('is read as "%s"', (label, extra) => {
    expect(draw(extra).button.getAttribute('aria-label')).toBe(label);
  });

  it('shows no value before the reveal, even when it is given one', () => {
    const { container } = draw({ voteLabel: String(SECRET), isSelf: true });
    expect(container.innerHTML).not.toContain(String(SECRET));
    expect(cardOf(container).dataset.state).toBe('hidden');
  });

  it('keeps hero, name and card the same elements when rows turn into mirrored pairs', () => {
    const { button, rerender, all } = draw();
    const parts = () => ['seat-avatar-box', 'seat-name', 'seat-card-slot'].map((id) => within(button).getByTestId(id));
    const before = parts();
    const card = cardOf(button);
    rerender(<PhoneSeat {...all} shape="pairs" side="right" width={90} height={52} />);
    expect(parts()).toEqual(before);
    parts().forEach((el, i) => expect(el).toBe(before[i]));
    expect(cardOf(button)).toBe(card);
    expect(button.dataset).toMatchObject({ shape: 'pairs', side: 'right' });
    expect(button.style.gridTemplateRows).toBe('36px 16px');
  });

  it('gives the card a fixed size, 40px wide only for the doubling scale', () => {
    const { button, rerender, all } = draw();
    const slot = within(button).getByTestId('seat-card-slot');
    expect(slot.style).toMatchObject({ width: '28px', height: '32px' });
    expect(within(slot).getByTestId('card').dataset.size).toBe('fill');
    rerender(<PhoneSeat {...all} wideCard />);
    expect(slot.style.width).toBe('40px');
  });

  it.each([['host', '*'], ['co-host', '+']] as const)('marks the %s outside the hero box', (role, mark) => {
    const { button } = draw({ role });
    const el = within(button).getByTestId('seat-role');
    expect(el.textContent).toBe(mark);
    expect(el.closest('[data-testid="seat-avatar-box"]')).toBeNull();
    expect(within(button).getByTestId('seat-name').textContent).toBe('Mia');
  });

  it('shows the lines of fitName and keeps a same-name number', () => {
    const { button } = draw({ name: 'Bartholomew Longfellow (2)' });
    const lines = Array.from(within(button).getByTestId('seat-name').children, (el) => el.textContent!);
    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatch(/… \(2\)$/);
  });

  it('outlines your hero inside its edge and dims only the hero of who is away', () => {
    const { button } = draw({ isSelf: true, isOffline: true, dimmed: true });
    const hero = within(button).getByTestId('seat-avatar');
    expect(hero.style.outlineOffset).toBe('-2px');
    expect(hero.className).toContain('opacity-50');
    expect(button.querySelectorAll('.opacity-50')).toHaveLength(1);
    expect(button.className).toContain('pst-own');
    expect(button.className).toContain('pst-offline');
  });

  it('stands still in a pair with no room to bob', () => {
    const { button, rerender, all } = draw({ shape: 'pairs', width: 90, height: 44 });
    const hero = within(button).getByTestId('seat-avatar');
    expect(hero.className).toContain('seat-bob-off');
    rerender(<PhoneSeat {...all} height={80} />);
    expect(hero.className).not.toContain('seat-bob-off');
  });
});

describe('MoreSeat', () => {
  const draw = (extra: Partial<MoreSeatProps> = {}) => {
    const onOpen = vi.fn();
    const all: MoreSeatProps = {
      team: 'developers', hidden: 9, voted: 7, revealed: false, shape: 'rows', side: 'left',
      x: 0, y: 0, width: 180, height: 45, onOpen, ...extra,
    };
    render(<MoreSeat {...all} />);
    return { onOpen, button: screen.getByTestId('more-seat') };
  };

  it.each<[string, Partial<MoreSeatProps>]>([
    ['+97 voted', {}],
    ['+97/9', { shape: 'pairs' }],
    ['+9see votes', { revealed: true }],
    ['+9votes', { revealed: true, shape: 'pairs' }],
  ])('shows "%s"', (text, extra) => {
    expect(draw(extra).button.textContent).toBe(text);
  });

  it.each<[string, Partial<MoreSeatProps>]>([
    ['9 more Developers, 7 have voted. Show all players', {}],
    ['1 more Developer, 1 has voted. Show all players', { hidden: 1, voted: 1 }],
    ['9 more QA, 7 have voted. Show all players', { team: 'qa' }],
    ['1 more QA, 0 have voted. Show all players', { team: 'qa', hidden: 1, voted: 0 }],
  ])('is read as "%s"', (label, extra) => {
    expect(draw(extra).button.getAttribute('aria-label')).toBe(label);
  });

  it('has what ThrowLayer looks for, and no player id', () => {
    const { button } = draw({ team: 'qa' });
    expect(button.dataset.throwOverflow).toBe('qa');
    expect(button.hasAttribute('data-player-id')).toBe(false);
    const box = within(button).getByTestId('seat-avatar-box');
    expect(box.style).toMatchObject({ width: '28px', height: '28px' });
    expect(box.querySelector(':scope > [data-testid="seat-avatar-content"]')).not.toBeNull();
  });

  it('takes focus and opens its team once', () => {
    const { button, onOpen } = draw();
    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith('developers');
    expect(document.activeElement).toBe(button);
  });
});
