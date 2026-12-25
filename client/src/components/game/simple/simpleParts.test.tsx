import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { SimpleTicketCard } from './SimpleTicketCard';
import { useFinalizePicks } from './table/finalizePicksStore';
import { SimpleHostBar } from './SimpleHostBar';
import { LobbySettingsStorage } from '@/lib/utils/lobbySettingsStorage';

let mockCountdown: number | null = null;
vi.mock('@/lib/hooks/useRevealCountdown', () => ({ useRevealCountdown: () => mockCountdown }));
const mockEmit = vi.fn();
const mockSocketEmit = vi.fn();
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector?: (s: unknown) => unknown) => {
    const state = { emit: mockEmit, socket: { emit: mockSocketEmit } };
    return selector ? selector(state) : state;
  },
}));

const t1 = { id: 't1', title: 'ABC-1', description: '' };
const t2 = { id: 't2', title: 'ABC-2', description: 'Do the thing' };
const t3 = { id: 't3', title: 'ABC-3', description: '' };

function seedTicket(baseUrl?: string, ticket: any = t2) {
  useGameState.setState({
    currentLobby: {
      id: 'L1',
      gamePhase: 'battle',
      tickets: [t1, t2, t3],
      completedTickets: [],
      currentTicket: ticket,
      jiraSettings: baseUrl ? { baseUrl } : undefined,
    } as any,
  });
}

describe('SimpleTicketCard', () => {
  it('shows position, h1 title and description', () => {
    seedTicket();
    render(<SimpleTicketCard />);
    expect(screen.getByText('Ticket 2 of 3')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('ABC-2');
    expect(screen.getByText('Do the thing')).toBeTruthy();
  });

  it('links to Jira for a safe base URL', () => {
    seedTicket('https://x.atlassian.net/browse/');
    render(<SimpleTicketCard />);
    const a = screen.getByRole('link');
    expect(a.getAttribute('href')).toBe('https://x.atlassian.net/browse/ABC-2');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('renders plain text for an unsafe base URL', () => {
    seedTicket('javascript:alert(1)');
    render(<SimpleTicketCard />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('ABC-2');
  });

  it('omits the description when empty', () => {
    seedTicket(undefined, t1);
    render(<SimpleTicketCard />);
    expect(screen.queryByText('Show more')).toBeNull();
  });
});

function seedHost(phase: 'battle' | 'discussion', role: 'host' | 'player', agreed = true) {
  const me = { id: 'p1', name: 'Me', team: 'developers', hasSubmittedScore: false, currentScore: 5 };
  const other = {
    id: 'p2', name: 'O', team: 'qa', hasSubmittedScore: phase === 'battle',
    currentScore: agreed ? 5 : 8,
  };
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: {
      id: 'L1',
      gamePhase: phase,
      hostId: role === 'host' ? 'p1' : 'p2',
      coHostIds: [],
      players: [me, other],
      teams: { developers: [me], qa: [other] },
      tickets: [t1],
      currentTicket: t1,
      discussionStatus: {
        ticketId: 't1',
        teamStatuses: agreed
          ? { developers: { status: 'agreed', value: 5, votedValues: [5] }, qa: { status: 'agreed', value: 5, votedValues: [5] } }
          : { developers: { status: 'split', votedValues: [3, 8] }, qa: { status: 'split', votedValues: [3, 8] } },
      },
    } as any,
  });
}

describe('SimpleHostBar', () => {
  beforeEach(() => {
    mockEmit.mockClear();
    mockSocketEmit.mockClear();
    mockCountdown = null;
    useFinalizePicks.setState({ ticketId: null, picks: {} });
  });

  it('battle: Reveal cards emits force_reveal, End Session present', () => {
    seedHost('battle', 'host');
    render(<SimpleHostBar />);
    expect(screen.getByRole('navigation', { name: 'Host controls' })).toBeTruthy();
    fireEvent.click(screen.getByText('Reveal cards'));
    expect(mockEmit).toHaveBeenCalledWith('force_reveal');
    expect(screen.getByText('End Session')).toBeTruthy();
    expect(screen.queryByText('Force Reveal')).toBeNull();
  });

  it('battle with no votes: Reveal cards disabled with a hint', () => {
    seedHost('battle', 'host');
    const s = useGameState.getState();
    useGameState.setState({
      currentLobby: {
        ...s.currentLobby!,
        players: s.currentLobby!.players.map((p: any) => ({ ...p, hasSubmittedScore: false })),
      } as any,
    });
    render(<SimpleHostBar />);
    const btn = screen.getByText('Reveal cards') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(screen.getByText('Nobody has voted yet.')).toBeTruthy();
    fireEvent.click(btn);
    expect(mockEmit).not.toHaveBeenCalled();
  });

  function setLobby(patch: any, allVoted = false) {
    const s = useGameState.getState();
    useGameState.setState({
      currentLobby: {
        ...s.currentLobby!,
        players: s.currentLobby!.players.map((p: any) => ({ ...p, hasSubmittedScore: allVoted ? true : p.hasSubmittedScore })),
        ...patch,
      } as any,
    });
  }

  it('pulses when everyone voted and autoReveal is off', () => {
    seedHost('battle', 'host');
    setLobby({}, true);
    render(<SimpleHostBar />);
    const btn = screen.getByText('Reveal cards');
    expect(btn.getAttribute('data-pulse')).toBe('true');
    expect(btn.className).toContain('ring-green-400');
  });

  it('does not pulse with autoReveal on', () => {
    seedHost('battle', 'host');
    setLobby({ estimationSettings: { scaleType: 'fibonacci', autoReveal: true } }, true);
    render(<SimpleHostBar />);
    expect(screen.getByText('Reveal cards').getAttribute('data-pulse')).toBe('false');
  });

  it('hides Reveal cards during the countdown', () => {
    seedHost('battle', 'host');
    mockCountdown = 2;
    render(<SimpleHostBar />);
    expect(screen.queryByText('Reveal cards')).toBeNull();
  });

  it('discussion agreed: Advance Now emits advancePhaseNow, no Finalize ticket', () => {
    seedHost('discussion', 'host', true);
    render(<SimpleHostBar />);
    fireEvent.click(screen.getByText('Advance Now'));
    expect(mockEmit).toHaveBeenCalledWith('advancePhaseNow', { lobbyId: 'L1', playerId: 'p1' });
    expect(screen.queryByText('Finalize ticket')).toBeNull();
    expect(screen.getByText('End Session')).toBeTruthy();
    expect(screen.queryByText('Reveal cards')).toBeNull();
  });

  it('discussion split: Advance Now locked, Finalize ticket needs a staged pick', () => {
    seedHost('discussion', 'host', false);
    render(<SimpleHostBar />);
    expect((screen.getByText('Advance Now') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Advance Now unlocks when every team agrees.')).toBeTruthy();
    const fin = screen.getByText('Finalize ticket') as HTMLButtonElement;
    expect(fin.disabled).toBe(true);
  });

  it('staged picks enable Finalize ticket and send one finalize_estimate', () => {
    seedHost('discussion', 'host', false);
    useFinalizePicks.getState().setPick('t1', 'developers', 5);
    useFinalizePicks.getState().setPick('t1', 'qa', 8);
    render(<SimpleHostBar />);
    const fin = screen.getByText('Finalize ticket') as HTMLButtonElement;
    expect(fin.disabled).toBe(false);
    fireEvent.click(fin);
    const calls = mockEmit.mock.calls.filter((c) => c[0] === 'finalize_estimate');
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toEqual({ developers: 5, qa: 8 });
  });

  it('a staged pick for an older ticket does not enable Finalize ticket', () => {
    seedHost('discussion', 'host', false);
    useFinalizePicks.getState().setPick('t0', 'developers', 5);
    useFinalizePicks.getState().setPick('t0', 'qa', 8);
    render(<SimpleHostBar />);
    expect((screen.getByText('Finalize ticket') as HTMLButtonElement).disabled).toBe(true);
  });

  it('nobody taking part: hint, no Finalize ticket', () => {
    seedHost('discussion', 'host', true);
    setLobby({
      discussionStatus: {
        ticketId: 't1',
        teamStatuses: {
          developers: { status: 'skipped', votedValues: [] },
          qa: { status: 'skipped', votedValues: [] },
        },
      },
    });
    render(<SimpleHostBar />);
    expect((screen.getByText('Advance Now') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('No team is taking part. Finalize the ticket on the table.')).toBeTruthy();
    expect(screen.queryByText('Finalize ticket')).toBeNull();
  });

  it('End Session confirms before emitting abandon_quest', () => {
    seedHost('battle', 'host');
    render(<SimpleHostBar />);
    fireEvent.click(screen.getByText('End Session'));
    expect(mockEmit).not.toHaveBeenCalledWith('abandon_quest');
    // WR-06: session wording, not quest wording.
    expect(screen.getByText(/End this session\?/)).toBeTruthy();
    expect(screen.getByText('Progress on the remaining tickets is discarded.')).toBeTruthy();
    expect(screen.queryByText(/abandon this quest/)).toBeNull();
    // The dialog is modal, so the host bar behind it is hidden from assistive tech.
    const dialog = screen.getByRole('alertdialog', { name: /End this session\?/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'End Session' }));
    expect(mockEmit.mock.calls.filter((c) => c[0] === 'abandon_quest')).toHaveLength(1);
  });

  it('non-host gets nothing', () => {
    seedHost('battle', 'player');
    const { container } = render(<SimpleHostBar />);
    expect(container.innerHTML).toBe('');
  });

  it('publishes its height so the connection pill sits inside the bar', () => {
    seedHost('battle', 'host');
    const root = document.documentElement;
    const { unmount } = render(<SimpleHostBar />);
    const nav = screen.getByRole('navigation', { name: 'Host controls' });
    expect(nav.className).toContain('[--pill-room:56px]');
    expect(root.style.getPropertyValue('--end-screen-bar-h')).toMatch(/^\d+px$/);
    expect(root.style.getPropertyValue('--end-screen-pill-shift')).toBe('50%');
    unmount();
    expect(root.style.getPropertyValue('--end-screen-bar-h')).toBe('');
  });

  it('non-host leaves the pill variables alone', () => {
    seedHost('battle', 'player');
    render(<SimpleHostBar />);
    expect(document.documentElement.style.getPropertyValue('--end-screen-bar-h')).toBe('');
  });

  it('has no combat buttons', () => {
    seedHost('battle', 'host');
    render(<SimpleHostBar />);
    expect(screen.queryByText(/Attack|Heal|Revive|Ability|Item/)).toBeNull();
  });
});

describe('SimpleHostBar throwing switch (Phase 58 D-22)', () => {
  const settings = { scaleType: 'doubling', autoAdvance: true, autoReveal: true };

  beforeEach(() => {
    mockEmit.mockClear();
    mockCountdown = null;
    localStorage.clear();
    useFinalizePicks.setState({ ticketId: null, picks: {} });
  });

  function seed(phase: 'battle' | 'discussion', patch: any = {}, role: 'host' | 'player' = 'host') {
    seedHost(phase, role);
    useGameState.setState({
      currentLobby: {
        ...useGameState.getState().currentLobby!,
        estimationSettings: settings,
        ...patch,
      } as any,
    });
  }

  const toggle = () => screen.getByRole('button', { name: /^Throwing/ });

  it.each(['battle', 'discussion'] as const)('shows the host an On switch during %s when the setting is absent', (phase) => {
    seed(phase);
    render(<SimpleHostBar />);
    expect(toggle().getAttribute('aria-pressed')).toBe('true');
    expect(toggle().textContent).toBe('On');
    // WCAG 2.5.3: the word on the button is part of its name.
    expect(toggle().getAttribute('aria-label')).toBe('Throwing: On');
    expect(toggle().title).toBe('Throwing is on. Turn it off for everyone.');
  });

  it('shows a co-host the switch', () => {
    seed('battle', { coHostIds: ['p1'] }, 'player');
    render(<SimpleHostBar />);
    expect(toggle()).toBeTruthy();
  });

  it('shows a plain player no switch', () => {
    seed('battle', {}, 'player');
    render(<SimpleHostBar />);
    expect(screen.queryByRole('button', { name: /^Throwing/ })).toBeNull();
  });

  it('one tap turns throwing off for the lobby and changes only that in the saved preset', () => {
    // A co-host's own preset can differ from the lobby's settings.
    LobbySettingsStorage.updateEstimationSettings({ scaleType: 'tshirt', autoReveal: false });
    seed('battle');
    render(<SimpleHostBar />);
    fireEvent.click(toggle());
    expect(mockEmit.mock.calls).toEqual([
      ['update_estimation_settings', { estimationSettings: { ...settings, throwingEnabled: false } }],
    ]);
    expect(LobbySettingsStorage.loadSettings().estimationSettings).toMatchObject({
      scaleType: 'tshirt',
      autoReveal: false,
      throwingEnabled: false,
    });
  });

  it('sends a default scale when the lobby has no settings yet', () => {
    seed('battle', { estimationSettings: undefined });
    render(<SimpleHostBar />);
    fireEvent.click(toggle());
    expect(mockEmit).toHaveBeenCalledWith('update_estimation_settings', {
      estimationSettings: { scaleType: 'fibonacci', throwingEnabled: false },
    });
  });

  it('shows Off when the lobby says off, and a tap turns it on', () => {
    seed('discussion', { estimationSettings: { ...settings, throwingEnabled: false } });
    render(<SimpleHostBar />);
    expect(toggle().getAttribute('aria-pressed')).toBe('false');
    expect(toggle().textContent).toBe('Off');
    expect(toggle().title).toBe('Throwing is off. Turn it on for everyone.');
    fireEvent.click(toggle());
    expect(mockEmit).toHaveBeenCalledWith('update_estimation_settings', {
      estimationSettings: { ...settings, throwingEnabled: true },
    });
  });

  it('is first in the bar tab order and takes no flex space', () => {
    seed('battle');
    render(<SimpleHostBar />);
    const nav = screen.getByRole('navigation', { name: 'Host controls' });
    expect(nav.querySelector('button')).toBe(toggle());
    expect(toggle().className).toContain('absolute');
  });
});
