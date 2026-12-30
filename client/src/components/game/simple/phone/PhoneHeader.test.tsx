import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useQuality } from '@/lib/settings/qualitySettings';
import { useGameState } from '@/lib/stores/useGameState';
import { PhoneHeader } from './PhoneHeader';
import { WatchingButton } from './WatchingButton';

const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('framer-motion', async (original) => ({
  ...(await original<object>()),
  useReducedMotion: () => motion.reduced,
}));

// Called once per render of the ticket button and nowhere else here.
const positionReads = vi.hoisted(() => vi.fn());
vi.mock('../SimpleTicketCard', async (original) => {
  const actual = await original<typeof import('../SimpleTicketCard')>();
  return {
    ...actual,
    useTicketPosition: () => {
      positionReads();
      return actual.useTicketPosition();
    },
  };
});

const tickets = [1, 2, 3, 4].map((n) => ({ id: `t${n}`, title: `SIMPLE-${n}`, description: '' }));

function seed({ phase = 'battle', leftMs = 252_000, timerOn = true, ticket = true, watchers = 0 } = {}) {
  useGameState.setState({
    currentLobby: {
      id: 'L1',
      gamePhase: phase,
      tickets,
      completedTickets: [],
      currentTicket: ticket ? tickets[0] : undefined,
      timerSettings: { enabled: timerOn },
      currentTimer: { isActive: true, startedAt: Date.now(), durationMs: leftMs },
      players: [
        { id: 'p1', name: 'Me', team: 'developers' },
        ...Array.from({ length: watchers }, (_, i) => ({ id: `s${i}`, name: `S${i}`, team: 'spectators' })),
      ],
    } as any,
  });
}

const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const timer = () => screen.queryByTestId('phone-timer');
const onOpen = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  motion.reduced = false;
  useQuality.setState({ animations: 'full' } as any);
  onOpen.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('PhoneHeader ticket', () => {
  it('shows title and number apart, and names the button in full', () => {
    seed();
    render(<PhoneHeader onOpenTicket={onOpen} />);
    const button = screen.getByRole('button', { name: 'SIMPLE-1 1/4. Show the ticket' });
    expect(button).toBe(screen.getByTestId('ticket-row'));
    expect(button.getAttribute('aria-label')).toContain(button.textContent);
    expect(button.getAttribute('aria-haspopup')).toBe('dialog');
    expect(within(button).getByText('SIMPLE-1').className).toBe('psh-title');
    expect(within(button).getByText('1/4').className).toBe('psh-number');
    const css = readFileSync(resolve(__dirname, 'phone-header.css'), 'utf8');
    expect(css).toMatch(/\.psh-number \{\s*flex: none;/);
  });

  it('opens the ticket and takes the focus', () => {
    seed();
    render(<PhoneHeader onOpenTicket={onOpen} />);
    fireEvent.click(screen.getByTestId('ticket-row'));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(screen.getByTestId('ticket-row'));
  });

  it('renders nothing without a ticket', () => {
    seed({ ticket: false });
    const { container } = render(<PhoneHeader onOpenTicket={onOpen} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('PhoneHeader timer', () => {
  it('shows the time left, wider for five characters', () => {
    seed();
    const { unmount } = render(<PhoneHeader onOpenTicket={onOpen} />);
    expect(timer()!.textContent).toBe('4:12');
    expect(timer()!.classList.contains('psh-timer-wide')).toBe(false);
    unmount();
    seed({ leftMs: 899_000 });
    render(<PhoneHeader onOpenTicket={onOpen} />);
    expect(timer()!.textContent).toBe('14:59');
    expect(timer()!.classList.contains('psh-timer-wide')).toBe(true);
  });

  it.each([
    ['with the timer off', { timerOn: false }],
    ['in reveal', { phase: 'reveal' }],
    ['in discussion', { phase: 'discussion' }],
  ])('is not there %s', (_, options) => {
    seed(options);
    render(<PhoneHeader onOpenTicket={onOpen} />);
    expect(timer()).toBeNull();
  });

  it('turns red below 30 seconds and says so once', () => {
    seed({ leftMs: 31_000 });
    render(<PhoneHeader onOpenTicket={onOpen} />);
    const status = screen.getByRole('status');
    tick(1000);
    expect(timer()!.textContent).toBe('0:30');
    expect(timer()!.classList.contains('psh-timer-last')).toBe(false);
    expect(status.textContent).toBe('');

    tick(1000);
    expect(timer()!.classList.contains('psh-timer-last')).toBe(true);
    expect(timer()!.classList.contains('psh-pulse')).toBe(true);
    expect(status.textContent).toBe('30 seconds left to vote');

    const sentence = status.firstChild;
    tick(5000);
    expect(timer()!.textContent).toBe('0:24');
    expect(status.firstChild).toBe(sentence);
    expect(status.textContent).toBe('30 seconds left to vote');
  });

  it.each(['system', 'setting'])('does not pulse with reduced motion (%s)', (source) => {
    if (source === 'system') motion.reduced = true;
    else useQuality.setState({ animations: 'reduced' } as any);
    seed({ leftMs: 20_000 });
    render(<PhoneHeader onOpenTicket={onOpen} />);
    expect(timer()!.classList.contains('psh-timer-last')).toBe(true);
    expect(timer()!.classList.contains('psh-pulse')).toBe(false);
  });

  it('does not render the ticket button on a tick', () => {
    seed();
    render(<PhoneHeader onOpenTicket={onOpen} />);
    positionReads.mockClear();
    tick(3000);
    expect(timer()!.textContent).toBe('4:09');
    expect(positionReads).not.toHaveBeenCalled();
  });
});

describe('WatchingButton', () => {
  it('holds the number and the words, one shown per orientation', () => {
    seed({ watchers: 2 });
    render(<WatchingButton onOpen={onOpen} />);
    const button = screen.getByRole('button', { name: '2 watching' });
    const short = button.querySelector('.psh-watching-short')!;
    expect(short.querySelector('svg')).toBeTruthy();
    expect(short.textContent).toBe('2');
    expect(button.querySelector('.psh-watching-words')!.textContent).toBe('2 watching');

    const css = readFileSync(resolve(__dirname, 'phone-header.css'), 'utf8');
    const [upright, sideways] = css.split('@container phone-simple (orientation: landscape)');
    expect(upright).toMatch(/\.psh-watching-words \{\s*display: none;/);
    expect(sideways).toMatch(/\.psh-watching-short \{\s*display: none;/);
    expect(sideways).toMatch(/\.psh-watching-words \{\s*display: inline;/);
  });

  it('is one start for the watchers\' throws', () => {
    seed({ watchers: 2 });
    const { container } = render(<WatchingButton onOpen={onOpen} />);
    const anchors = container.querySelectorAll('[data-throw-anchor="spectators"]');
    expect(anchors).toHaveLength(1);
    expect(anchors[0]).toBe(screen.getByTestId('watching-button'));
  });

  it.each([[1, false], [9, false], [10, true]])('names %i watching (wide: %s)', (watchers, wide) => {
    seed({ watchers });
    render(<WatchingButton onOpen={onOpen} />);
    const button = screen.getByRole('button', { name: `${watchers} watching` });
    expect(button.classList.contains('psh-watching-wide')).toBe(wide);
  });

  it('renders nothing when nobody watches', () => {
    seed();
    const { container } = render(<WatchingButton onOpen={onOpen} />);
    expect(container.innerHTML).toBe('');
  });

  it('opens the list and takes the focus', () => {
    seed({ watchers: 1 });
    render(<WatchingButton onOpen={onOpen} />);
    fireEvent.click(screen.getByTestId('watching-button'));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(screen.getByTestId('watching-button'));
  });
});
