import React from 'react';
import { render, screen, within, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { MOBILE_QUERY } from '@/hooks/use-is-mobile';
import { formatTicketResult } from './formatResults';
import { TicketCompleteScreen, NEXT_TICKET_RETRY_MS } from './TicketCompleteScreen';

const mockEmit = vi.fn();
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: () => ({ emit: mockEmit }),
}));
vi.mock('@/components/ui/MusicControls', () => ({ MusicControls: () => null }));
vi.mock('@/components/ui/CinematicBackground', () => ({ CinematicBackground: () => null }));
vi.mock('framer-motion', async (orig) => ({
  ...(await orig<typeof import('framer-motion')>()),
  motion: new Proxy(
    {},
    {
      get: (_t, tag: string) =>
        React.forwardRef(({ initial, animate, transition, whileHover, whileTap, ...rest }: any, ref) =>
          React.createElement(tag, { ...rest, ref }),
        ),
    },
  ),
}));

const t = (id: string) => ({ id, title: `Title ${id}`, description: `Desc ${id}` });
const c1 = {
  ...t('t1'),
  storyPoints: 8,
  teamBreakdown: {
    developers: { participated: true, consensusScore: 5 },
    qa: { participated: true, consensusScore: 3 },
  },
};

function seed(opts: { isHost?: boolean; coHost?: boolean; completed?: unknown; current?: unknown } = {}) {
  const me = { id: 'p1', name: 'Me', team: 'developers', avatar: 'wizard', isHost: opts.isHost ?? true };
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: {
      id: 'l1',
      gamePhase: 'next_level',
      hostId: opts.coHost || opts.isHost === false ? 'other' : 'p1',
      coHostIds: opts.coHost ? ['p1'] : [],
      players: [me],
      tickets: [t('t1'), t('t2'), t('t3')],
      completedTickets: 'completed' in opts ? opts.completed : [c1],
      currentTicket: 'current' in opts ? opts.current : t('t2'),
    } as any,
  });
}

describe('TicketCompleteScreen content', () => {
  beforeEach(() => {
    mockEmit.mockClear();
  });

  it('renders completed ticket, progress and up next', () => {
    seed();
    render(<TicketCompleteScreen />);
    expect(screen.getByTestId('ticket-complete-screen')).toBeTruthy();
    expect(screen.getAllByText('Objective Complete!').length).toBeGreaterThan(0);
    const row = screen.getByTestId('ticket-result-row');
    expect(row.getAttribute('data-variant')).toBe('detail');
    expect(within(row).getByText('Title t1')).toBeTruthy();
    expect(within(row).getByText('Desc t1')).toBeTruthy();
    expect(screen.getByText('Progress: 1 / 3')).toBeTruthy();
    expect(screen.getByText('Up next:').parentElement?.textContent).toContain('Title t2');
  });

  it('derives Up next from the first uncompleted ticket, ignoring a stale currentTicket', () => {
    seed({ current: t('t1') });
    render(<TicketCompleteScreen />);
    expect(screen.getByText('Up next:').parentElement?.textContent).toContain('Title t2');
  });

  it('omits Up next when every ticket is completed', () => {
    seed({ completed: [c1, { ...c1, ...t('t2') }, { ...c1, ...t('t3') }] });
    render(<TicketCompleteScreen />);
    expect(screen.queryByText('Up next:')).toBeNull();
  });

  it('is neutral without slots', () => {
    seed();
    const { container } = render(<TicketCompleteScreen />);
    expect(screen.queryByText(/defeated/i)).toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });

  it('renders slots in position', () => {
    seed();
    render(
      <TicketCompleteScreen
        art={<div data-testid="art" />}
        headline={<div data-testid="hl" />}
        report={<div data-testid="rp" />}
      />,
    );
    const row = screen.getByTestId('ticket-result-row');
    expect(screen.getByTestId('art').compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId('hl').compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(row.compareDocumentPosition(screen.getByTestId('rp')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('handles missing completedTickets', () => {
    seed({ completed: undefined });
    render(<TicketCompleteScreen />);
    expect(screen.getByText('Progress: 0 / 3')).toBeTruthy();
    expect(screen.queryByTestId('ticket-result-row')).toBeNull();
  });

  it('returns null without a lobby', () => {
    useGameState.setState({ currentLobby: null as any });
    const { container } = render(<TicketCompleteScreen />);
    expect(container.innerHTML).toBe('');
  });
});

describe('TicketCompleteScreen action bar', () => {
  beforeEach(() => {
    mockEmit.mockClear();
  });

  it('host sees Next, Copy, Abandon in order', () => {
    seed();
    render(<TicketCompleteScreen />);
    const nav = screen.getByRole('navigation', { name: 'Actions' });
    const names = within(nav).getAllByRole('button').map((b) => b.textContent);
    expect(names[0]).toBe('Next Ticket');
    expect(names[1]).toMatch(/Copy Results/);
    expect(names[2]).toBe('Abandon Quest');
    expect(within(nav).queryByText('Waiting for host…')).toBeNull();
  });

  it('Next Ticket emits proceed_next_level once', () => {
    seed();
    render(<TicketCompleteScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Next Ticket' }));
    expect(mockEmit).toHaveBeenCalledTimes(1);
    expect(mockEmit).toHaveBeenCalledWith('proceed_next_level');
  });

  it('a double click on Next Ticket emits once and disables the button (WR-04)', () => {
    seed();
    render(<TicketCompleteScreen />);
    // The framer-motion mock remounts the button on every render, so re-query it.
    const nextBtn = () => screen.getByRole('button', { name: 'Next Ticket' }) as HTMLButtonElement;
    const btn = nextBtn();
    // Same tick: both clicks land before React re-renders the disabled state.
    act(() => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    fireEvent.click(nextBtn());
    expect(mockEmit.mock.calls.filter((c) => c[0] === 'proceed_next_level')).toHaveLength(1);
    expect(nextBtn().disabled).toBe(true);
  });

  it('re-enables Next Ticket if the phase has not changed after the retry window (WR-04)', () => {
    vi.useFakeTimers();
    try {
      seed();
      render(<TicketCompleteScreen />);
      const nextBtn = () => screen.getByRole('button', { name: 'Next Ticket' }) as HTMLButtonElement;
      fireEvent.click(nextBtn());
      expect(nextBtn().disabled).toBe(true);
      act(() => {
        vi.advanceTimersByTime(NEXT_TICKET_RETRY_MS);
      });
      expect(nextBtn().disabled).toBe(false);
      fireEvent.click(nextBtn());
      expect(mockEmit.mock.calls.filter((c) => c[0] === 'proceed_next_level')).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Copy Results copies and shows feedback', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    seed();
    render(<TicketCompleteScreen />);
    fireEvent.click(screen.getByRole('button', { name: /Copy Results/ }));
    await waitFor(() => expect(screen.getByText('✅ Copied!')).toBeTruthy());
    expect(writeText).toHaveBeenCalledWith(formatTicketResult(c1 as any));
  });

  it('shows an alert when copy fails', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('no')) }, configurable: true });
    seed();
    render(<TicketCompleteScreen />);
    fireEvent.click(screen.getByRole('button', { name: /Copy Results/ }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain("Couldn't copy results. Select the text manually or try again.");
    spy.mockRestore();
  });

  it('hides Copy Results without a completed ticket', () => {
    seed({ completed: [] });
    render(<TicketCompleteScreen />);
    expect(screen.queryByRole('button', { name: /Copy Results/ })).toBeNull();
  });

  it('Abandon Quest emits only after confirm', () => {
    seed();
    render(<TicketCompleteScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Abandon Quest' }));
    expect(mockEmit).not.toHaveBeenCalledWith('abandon_quest');
    expect(screen.getByText(/Are you sure you want to abandon/)).toBeTruthy();
    const nav = screen.getByRole('navigation', { name: 'Actions' });
    const confirm = screen
      .getAllByRole('button', { name: 'Abandon Quest' })
      .find((b) => !nav.contains(b));
    fireEvent.click(confirm!);
    expect(mockEmit).toHaveBeenCalledWith('abandon_quest');
  });

  it('non-host sees waiting text and no buttons', () => {
    seed({ isHost: false });
    render(<TicketCompleteScreen />);
    const nav = screen.getByRole('navigation', { name: 'Actions' });
    expect(within(nav).getByText('Waiting for host…')).toBeTruthy();
    expect(within(nav).queryAllByRole('button')).toHaveLength(0);
  });

  it('co-host sees Next Ticket', () => {
    seed({ isHost: false, coHost: true });
    render(<TicketCompleteScreen />);
    expect(screen.getByRole('button', { name: 'Next Ticket' })).toBeTruthy();
  });

  it('host buttons appear reactively on host transfer', () => {
    seed({ isHost: false });
    render(<TicketCompleteScreen />);
    expect(screen.queryByRole('button', { name: 'Next Ticket' })).toBeNull();
    act(() => {
      useGameState.setState({ currentLobby: { ...useGameState.getState().currentLobby, hostId: 'p1' } as any });
    });
    expect(screen.getByRole('button', { name: 'Next Ticket' })).toBeTruthy();
  });
});

describe('TicketCompleteScreen abandonLabel', () => {
  beforeEach(() => {
    mockEmit.mockClear();
  });

  it('defaults to Abandon Quest', () => {
    seed();
    render(<TicketCompleteScreen />);
    expect(screen.getByRole('button', { name: 'Abandon Quest' })).toBeTruthy();
  });

  it('uses the custom label and still confirms before emitting', () => {
    seed();
    render(<TicketCompleteScreen abandonLabel="End Session" />);
    expect(screen.queryByRole('button', { name: 'Abandon Quest' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'End Session' }));
    expect(mockEmit).not.toHaveBeenCalledWith('abandon_quest');
    // WR-06: the confirm dialog uses session wording, not quest wording.
    expect(screen.getByText(/End this session\?/)).toBeTruthy();
    expect(screen.getByText('Progress on the remaining tickets is discarded.')).toBeTruthy();
    expect(screen.queryByText(/abandon this quest/)).toBeNull();
    const nav = screen.getByRole('navigation', { name: 'Actions' });
    const confirm = screen
      .getAllByRole('button', { name: 'End Session' })
      .find((b) => !nav.contains(b));
    fireEvent.click(confirm!);
    expect(mockEmit).toHaveBeenCalledWith('abandon_quest');
  });
});

/** Makes useIsMobile() true, as on a phone. Returns the undo. */
function onPhone(): () => void {
  const real = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query === MOBILE_QUERY,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  })) as unknown as typeof window.matchMedia;
  return () => {
    window.matchMedia = real;
  };
}

/** The buttons of the bottom bar. */
const barButtons = () =>
  within(screen.getByRole('navigation', { name: 'Actions' }))
    .queryAllByRole('button')
    .map((b) => b.textContent);

describe('TicketCompleteScreen on a phone', () => {
  let restore: () => void;
  beforeEach(() => {
    mockEmit.mockClear();
    restore = onPhone();
  });
  afterEach(() => restore());

  const openMenu = () => fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
  const menuRow = (name: string) =>
    within(screen.getByRole('dialog')).queryByRole('button', { name });

  it('the host has one button in the bar, Next Ticket, with the gold style', () => {
    seed();
    render(<TicketCompleteScreen />);
    expect(barButtons()).toEqual(['Next Ticket']);
    expect(screen.getByRole('button', { name: 'Next Ticket' }).className).toContain('phone-primary');
    expect(screen.queryByRole('button', { name: 'Abandon Quest' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next Ticket' }));
    expect(mockEmit).toHaveBeenCalledWith('proceed_next_level');
    expect((screen.getByRole('button', { name: 'Next Ticket' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('Copy Results sits with the results, not in the bar', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    seed();
    render(<TicketCompleteScreen />);
    const copy = screen.getByRole('button', { name: /Copy Results/ });
    expect(screen.getByRole('navigation', { name: 'Actions' }).contains(copy)).toBe(false);
    fireEvent.click(copy);
    await waitFor(() => expect(screen.getByText('✅ Copied!')).toBeTruthy());
    expect(writeText).toHaveBeenCalledWith(formatTicketResult(c1 as any));
  });

  it('without the right: waiting text, no buttons in the bar, no Copy and no red row', () => {
    seed({ isHost: false });
    render(<TicketCompleteScreen />);
    expect(barButtons()).toEqual([]);
    expect(screen.getByText('Waiting for host...')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Copy Results/ })).toBeNull();
    openMenu();
    expect(menuRow('Settings')).toBeTruthy();
    expect(menuRow('Abandon Quest')).toBeNull();
    expect(menuRow('End Session')).toBeNull();
  });

  it('Abandon Quest goes through the menu and the confirm, and Cancel focuses the menu button', async () => {
    seed();
    render(<TicketCompleteScreen />);
    openMenu();
    fireEvent.click(menuRow('Abandon Quest')!);
    const confirm = await screen.findByRole('alertdialog');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Menu' })),
    );
    expect(mockEmit).not.toHaveBeenCalled();

    openMenu();
    fireEvent.click(menuRow('Abandon Quest')!);
    const again = await screen.findByRole('alertdialog');
    fireEvent.click(within(again).getByRole('button', { name: 'Abandon Quest' }));
    expect(mockEmit).toHaveBeenCalledWith('abandon_quest');
  });

  it('a Simple table says End Session in the menu and the confirm', async () => {
    seed();
    render(<TicketCompleteScreen abandonLabel="End Session" />);
    openMenu();
    expect(menuRow('Abandon Quest')).toBeNull();
    fireEvent.click(menuRow('End Session')!);
    const confirm = await screen.findByRole('alertdialog');
    expect(within(confirm).getByText(/End this session\?/)).toBeTruthy();
    expect(mockEmit).not.toHaveBeenCalled();
  });
});
