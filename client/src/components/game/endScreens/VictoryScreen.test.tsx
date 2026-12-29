import React from 'react';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router';
import { useGameState } from '@/lib/stores/useGameState';
import { MOBILE_QUERY } from '@/hooks/use-is-mobile';
import { COPY_FAILED_MESSAGE } from './useCopyFeedback';
import { formatAllResults } from './formatResults';
import { VictoryScreen } from './VictoryScreen';

const { mockEmit, mockPlaySuccess, mockViewport } = vi.hoisted(() => ({
  mockEmit: vi.fn(),
  mockPlaySuccess: vi.fn(),
  mockViewport: { viewportHeight: 900 },
}));

vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: Object.assign(() => ({ emit: mockEmit }), {
    setState: vi.fn(),
    getState: () => ({ socket: { connected: true } }),
  }),
}));
vi.mock('@/lib/stores/useAudio', () => ({
  useAudio: Object.assign(() => ({ playSuccess: mockPlaySuccess }), {
    getState: () => ({ playButtonSelect: vi.fn() }),
  }),
}));
vi.mock('@/lib/hooks/useViewport', () => ({
  useViewport: () => mockViewport,
}));
vi.mock('@/components/ui/MusicControls', () => ({ MusicControls: () => <div /> }));
vi.mock('@/components/ui/CinematicBackground', () => ({ CinematicBackground: () => <div /> }));
vi.mock('framer-motion', async (orig) => ({
  ...(await orig<typeof import('framer-motion')>()),
  useReducedMotion: () => true,
  motion: {
    button: ({ whileHover, whileTap, transition, ...rest }: any) => <button {...rest} />,
    div: ({ initial, animate, exit, transition, ...rest }: any) => <div {...rest} />,
  },
}));

const ticket = (i: number, sp: number, dev?: number, qa?: number, qaPresent?: boolean) => ({
  id: `t${i}`,
  title: `TICKET-${i}`,
  description: `desc ${i}`,
  storyPoints: sp,
  completedAt: '2026-01-01T00:00:00Z',
  teamBreakdown: {
    developers: { participated: dev !== undefined, consensusScore: dev },
    qa: { participated: qa !== undefined, consensusScore: qa, ...(qaPresent === undefined ? {} : { present: qaPresent }) },
  },
});

// Phase 63 D-01: storyPoints is the sum of the team values
const three = [ticket(1, 8, 5, 3), ticket(2, 3, 3), ticket(3, 8, 8)];

function seed(completed: any[], isHost = true, tickets: any[] = completed, coHost = false) {
  useGameState.setState({
    currentLobby: { id: 'L1', tickets, completedTickets: completed, gamePhase: 'victory', hostId: isHost ? 'p1' : 'other', coHostIds: coHost ? ['p1'] : [] } as any,
    currentPlayer: { id: 'p1', isHost } as any,
  });
}

function renderScreen(props: React.ComponentProps<typeof VictoryScreen> = {}) {
  return render(
    <MemoryRouter>
      <VictoryScreen {...props} />
    </MemoryRouter>,
  );
}

describe('VictoryScreen content', () => {
  beforeEach(() => {
    mockEmit.mockClear();
    mockPlaySuccess.mockClear();
    mockViewport.viewportHeight = 900;
    seed(three);
  });
  afterEach(() => {
    useGameState.setState({ currentLobby: null, currentPlayer: null } as any);
  });

  it('renders headline, totals and team split', () => {
    renderScreen();
    expect(screen.getByTestId('victory-screen')).toBeTruthy();
    expect(screen.getAllByText('Victory!').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { level: 2, name: 'All Objectives Complete!' })).toBeTruthy();
    expect(screen.getByText('Total Objectives: 3 • Total Story Points: 19')).toBeTruthy();
    expect(screen.getByText('16', { selector: '.text-blue-300' })).toBeTruthy();
    expect(screen.getByText('3', { selector: '.text-green-300' })).toBeTruthy();
  });

  it('hides the QA tile when QA was absent on every ticket (D-15)', () => {
    seed([ticket(1, 5, 5, undefined, false), ticket(2, 3, 3, undefined, false)]);
    const { container } = renderScreen();
    expect(screen.getByText('👨‍💻 Developers')).toBeTruthy();
    expect(screen.queryByText('🧪 QA Engineers')).toBeNull();
    expect(container.querySelector('.grid-cols-1')).toBeTruthy();
    expect(container.querySelector('.grid-cols-2')).toBeNull();
  });

  it('shows both tiles when QA is present on any ticket', () => {
    seed([ticket(1, 5, 5, undefined, false), ticket(2, 8, 5, 3, true)]);
    const { container } = renderScreen();
    expect(screen.getByText('🧪 QA Engineers')).toBeTruthy();
    expect(container.querySelector('.grid-cols-2')).toBeTruthy();
  });

  it('shows both tiles with no completed tickets', () => {
    seed([]);
    renderScreen();
    expect(screen.getByText('👨‍💻 Developers')).toBeTruthy();
    expect(screen.getByText('🧪 QA Engineers')).toBeTruthy();
  });

  it('orders headline, totals, report, then the toggle', () => {
    renderScreen({ report: <div data-testid="report-slot" /> });
    const head = screen.getByText('All Objectives Complete!');
    const totals = screen.getByText(/Total Objectives: 3/);
    const report = screen.getByTestId('report-slot');
    const toggle = screen.getByRole('button', { name: 'Show all 3 tickets' });
    const before = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(before(head, totals)).toBe(true);
    expect(before(totals, report)).toBe(true);
    expect(before(report, toggle)).toBe(true);
  });

  it('collapses the list by default and expands inline without a nested scroll', () => {
    const { container } = renderScreen();
    const toggle = screen.getByRole('button', { name: 'Show all 3 tickets' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryAllByTestId('ticket-result-row')).toHaveLength(0);

    fireEvent.click(toggle);
    const open = screen.getByRole('button', { name: 'Hide tickets' });
    expect(open.getAttribute('aria-expanded')).toBe('true');
    const rows = screen.getAllByTestId('ticket-result-row');
    expect(rows).toHaveLength(3);
    rows.forEach((r) => expect(r.getAttribute('data-variant')).toBe('compact'));
    expect(screen.getByText('Battle Summary')).toBeTruthy();
    expect(screen.getByText('Total Story Points Completed:')).toBeTruthy();
    const list = container.querySelector(`[id="${open.getAttribute('aria-controls')}"]`)!;
    expect(list).toBeTruthy();
    expect(list.querySelector('[class*="max-h-"], [class*="overflow-y-auto"]')).toBeNull();
    expect(list.className).not.toMatch(/max-h-|overflow-y-auto/);
  });

  it('shows the empty state with no toggle when nothing completed', () => {
    seed([], true, []);
    renderScreen();
    expect(screen.queryByRole('button', { name: /Show all/ })).toBeNull();
    expect(screen.getByText('No tickets completed')).toBeTruthy();
    expect(
      screen.getByText('The session ended before any ticket was estimated. Head back to the lobby to start a new one.'),
    ).toBeTruthy();
  });

  it('plays the success sound exactly once, even after a rerender', () => {
    const { rerender } = renderScreen();
    expect(mockPlaySuccess).toHaveBeenCalledTimes(1);
    act(() => {
      useGameState.setState({
        currentLobby: { id: 'L1', tickets: three, completedTickets: three, gamePhase: 'victory' } as any,
      });
    });
    rerender(
      <MemoryRouter>
        <VictoryScreen />
      </MemoryRouter>,
    );
    expect(mockPlaySuccess).toHaveBeenCalledTimes(1);
  });

  it('renders no art or boss copy without slots', () => {
    const { container } = renderScreen();
    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByText(/defeated all bosses/)).toBeNull();
  });
});

describe('VictoryScreen actions', () => {
  const writeText = vi.fn();
  beforeEach(() => {
    mockEmit.mockClear();
    mockPlaySuccess.mockClear();
    writeText.mockReset();
    writeText.mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    mockViewport.viewportHeight = 900;
  });
  afterEach(() => {
    useGameState.setState({ currentLobby: null, currentPlayer: null } as any);
  });

  it('host sees Back to Lobby then Copy All Results, no Leave Game', () => {
    seed(three);
    renderScreen();
    const nav = screen.getByRole('navigation', { name: 'Actions' });
    const buttons = Array.from(nav.querySelectorAll('button')).map((b) => b.textContent);
    expect(buttons[0]).toBe('Back to Lobby');
    expect(buttons[1]).toMatch(/Copy All Results/);
    expect(screen.queryByRole('button', { name: 'Leave Game' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Lobby' }));
    expect(mockEmit).toHaveBeenCalledTimes(1);
    expect(mockEmit).toHaveBeenCalledWith('return_to_lobby');
  });

  it('copies all results and shows feedback', async () => {
    seed(three);
    renderScreen();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Copy All Results/ }));
    });
    expect(writeText).toHaveBeenCalledWith(formatAllResults(three));
    expect(writeText.mock.calls[0][0].endsWith('\n\nTotal Story Points: 19')).toBe(true);
    expect(screen.getByText('✅ Copied!')).toBeTruthy();
  });

  it('shows an alert when the copy fails', async () => {
    writeText.mockRejectedValue(new Error('nope'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    seed(three);
    renderScreen();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Copy All Results/ }));
    });
    expect(screen.getByRole('alert').textContent).toBe(COPY_FAILED_MESSAGE);
  });

  it('host with no tickets has Back to Lobby but no copy button', () => {
    seed([], true, []);
    renderScreen();
    expect(screen.getByRole('button', { name: 'Back to Lobby' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Copy All Results/ })).toBeNull();
  });

  it('co-host gets Back to Lobby', () => {
    seed(three, false, three, true);
    renderScreen();
    expect(screen.getByRole('button', { name: 'Back to Lobby' })).toBeTruthy();
  });

  it('non-host only gets Leave Game, which emits once and disables', () => {
    seed(three, false);
    renderScreen();
    const nav = screen.getByRole('navigation', { name: 'Actions' });
    expect(nav.querySelectorAll('button')).toHaveLength(1);
    const leave = screen.getByRole('button', { name: 'Leave Game' }) as HTMLButtonElement;
    fireEvent.click(leave);
    fireEvent.click(leave);
    expect(mockEmit.mock.calls.filter((c) => c[0] === 'leave_lobby')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Back to Lobby' })).toBeNull();
  });

  it('renders 25 tickets in a single scroll container with the Actions bar last', () => {
    const many = Array.from({ length: 25 }, (_, i) => ticket(i + 1, 2, 2, 2));
    seed(many);
    const { container } = renderScreen();
    const main = screen.getByTestId('victory-screen');
    expect(main.className).toContain('h-screen');
    expect(main.className).toContain('overflow-y-auto');
    expect(container.querySelector('.battle-screen')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 25 tickets' }));
    expect(screen.getAllByTestId('ticket-result-row')).toHaveLength(25);
    const wrapper = screen.getByTestId('end-screen-content');
    const last = wrapper.lastElementChild!;
    expect(last.tagName).toBe('NAV');
    expect(last.getAttribute('aria-label')).toBe('Actions');
    expect(last.textContent).toContain('Back to Lobby');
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

describe('VictoryScreen on a phone', () => {
  let restore: () => void;
  beforeEach(() => {
    mockEmit.mockClear();
    restore = onPhone();
  });
  afterEach(() => {
    restore();
    useGameState.setState({ currentLobby: null, currentPlayer: null } as any);
  });

  it('the host has one button in the bar and Copy All Results above the list', () => {
    seed(three);
    renderScreen();
    expect(barButtons()).toEqual(['Back to Lobby']);
    const copy = screen.getByRole('button', { name: /Copy All Results/ });
    expect(screen.getByRole('navigation', { name: 'Actions' }).contains(copy)).toBe(false);
    const list = screen.getByRole('button', { name: 'Show all 3 tickets' });
    expect(copy.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Lobby' }));
    expect(mockEmit).toHaveBeenCalledWith('return_to_lobby');
    expect(screen.getByRole('button', { name: 'Menu' })).toBeTruthy();
  });

  it('without the right the one button is Leave Game, with no Copy', () => {
    seed(three, false);
    renderScreen();
    expect(barButtons()).toEqual(['Leave Game']);
    expect(screen.queryByRole('button', { name: /Copy All Results/ })).toBeNull();
  });
});
