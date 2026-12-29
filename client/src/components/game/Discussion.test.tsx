import React, { StrictMode } from 'react';
import { act, render, screen, within, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { Discussion } from './Discussion';

const mockEmit = vi.fn();
const mockSocketEmit = vi.fn();
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: () => ({ emit: mockEmit, socket: { emit: mockSocketEmit } }),
}));

function setup(estimationSettings?: Record<string, unknown>) {
  const me = {
    id: 'p1',
    name: 'Me',
    team: 'developers',
    avatar: 'wizard',
    isHost: true,
    currentScore: 8,
    hasSubmittedScore: true,
  };
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: {
      id: 'lobby-1',
      gamePhase: 'discussion',
      hostId: 'p1',
      players: [me],
      teams: { developers: [me], qa: [], spectators: [] },
      currentTicket: { id: 't1', title: 'TICKET-1', description: 'desc' },
      ...(estimationSettings ? { estimationSettings } : {}),
    } as any,
  });
  const { container } = render(<Discussion />);
  // Scope to the re-vote grid so vote-tally chips and Advance/Finalize buttons never match.
  const grid = container.querySelector('.fibonacci-grid') as HTMLElement;
  return within(grid.parentElement as HTMLElement);
}

function pickerLabels(scope: ReturnType<typeof within>): string[] {
  return scope
    .getAllByRole('button')
    .map((b: HTMLElement) => b.textContent ?? '')
    .filter((t: string) => t !== 'No Change' && t !== 'Update Vote');
}

const toastInfo = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { info: toastInfo } }));

describe('Discussion re-vote picker uses the lobby estimation scale', () => {
  beforeEach(() => {
    mockEmit.mockClear();
  });

  it('shows the doubling deck (1..256 and ?) for a doubling scale', () => {
    const scope = setup({ scaleType: 'doubling' });
    expect(pickerLabels(scope)).toEqual(['1', '2', '4', '8', '16', '32', '64', '128', '256', '?']);
  });

  it('shows XS..XL for a tshirt scale and sends the mapped story points', () => {
    const scope = setup({ scaleType: 'tshirt' });
    const labels = pickerLabels(scope);
    expect(labels).toHaveLength(6);
    expect(labels.slice(0, 5).map((l) => l.split(' ')[0])).toEqual(['XS', 'S', 'M', 'L', 'XL']);
    fireEvent.click(scope.getByText(/^M\b/));
    fireEvent.click(scope.getByText('Update Vote'));
    expect(mockEmit).toHaveBeenCalledWith('update_discussion_vote', { score: 5 });
  });

  it('shows the fibonacci deck plus ? when the lobby has no estimation settings', () => {
    const scope = setup();
    const labels = pickerLabels(scope);
    expect(labels).toEqual(expect.arrayContaining(['1', '2', '3', '5', '8', '13', '21']));
    expect(labels[labels.length - 1]).toBe('?');
  });
});

describe('Discussion host finalize (UAT lead G7J5W0: stuck in discussion)', () => {
  beforeEach(() => {
    mockSocketEmit.mockClear();
  });

  // Voting timed out: host (QA) voted 3, the Developers player never voted.
  function renderTimedOutDiscussion(meIsHost: boolean, coHost = false) {
    const host = { id: 'host', name: 'Host', team: 'qa', avatar: 'paladin', isHost: true, currentScore: 3, hasSubmittedScore: true };
    const dev = { id: 'dev', name: 'Dev', team: 'developers', avatar: 'warrior', isHost: false, hasSubmittedScore: false };
    useGameState.setState({
      currentPlayer: (meIsHost ? host : dev) as any,
      currentLobby: {
        id: 'lobby-1',
        gamePhase: 'discussion',
        hostId: 'host',
        coHostIds: coHost ? ['dev'] : [],
        players: [host, dev],
        teams: { developers: [dev], qa: [host], spectators: [] },
        currentTicket: { id: 't1', title: 'TICKET-1', description: 'desc' },
      } as any,
    });
    return render(<Discussion />);
  }

  it('lets the host advance with the voting team value when the other team never voted (D-12)', () => {
    renderTimedOutDiscussion(true);
    expect(screen.getByTestId('agreement-badge-developers').textContent).toBe('No votes');
    expect(screen.getByTestId('agreement-badge-qa').textContent).toBe('Agreed: 3');
    const advance = screen.getByRole('button', { name: 'Advance Now (Host)' }) as HTMLButtonElement;
    expect(advance.disabled).toBe(false);
    expect(screen.queryByTestId('finalize-row-qa')).toBeNull();
    fireEvent.click(advance);
    expect(mockSocketEmit).toHaveBeenCalledWith('advancePhaseNow', { lobbyId: 'lobby-1', playerId: 'host' });
  });

  it('shows a co-host the same host controls', () => {
    renderTimedOutDiscussion(false, true);
    expect(screen.getByRole('button', { name: 'Advance Now (Host)' })).toBeTruthy();
  });

  it('shows other players the badges but no host controls', () => {
    renderTimedOutDiscussion(false);
    expect(screen.getByTestId('agreement-badge-qa')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Advance Now (Host)' })).toBeNull();
    expect(screen.queryByText('Finalize this ticket')).toBeNull();
  });
});

describe('Discussion per-team consensus (Phase 63)', () => {
  beforeEach(() => {
    mockSocketEmit.mockClear();
  });

  const mk = (id: string, team: string, currentScore: number | '?', extra = {}) => ({
    id, name: id, team, avatar: 'warrior', isHost: false, currentScore, hasSubmittedScore: true, ...extra,
  });

  function renderTeams(dev: ReturnType<typeof mk>[], qa: ReturnType<typeof mk>[], estimationSettings?: Record<string, unknown>) {
    const host = { id: 'host', name: 'Host', team: 'spectators', avatar: 'paladin', isHost: true };
    useGameState.setState({
      currentPlayer: host as any,
      currentLobby: {
        id: 'lobby-1',
        gamePhase: 'discussion',
        hostId: 'host',
        players: [host, ...dev, ...qa],
        teams: { developers: dev, qa, spectators: [host] },
        currentTicket: { id: 't1', title: 'TICKET-1', description: 'desc' },
        ...(estimationSettings ? { estimationSettings } : {}),
      } as any,
    });
    return render(<Discussion />);
  }

  it('prod example: Dev 3,3,3 agreed, QA 5,8 split, per-team finalize emits { qa: 5 }', () => {
    renderTeams(
      [mk('d1', 'developers', 3), mk('d2', 'developers', 3), mk('d3', 'developers', 3)],
      [mk('q1', 'qa', 5), mk('q2', 'qa', 8)],
    );
    expect(screen.getByTestId('agreement-badge-developers').textContent).toBe('Agreed: 3');
    expect(screen.getByTestId('agreement-badge-qa').textContent).toBe('Split');
    expect((screen.getByRole('button', { name: 'Advance Now (Host)' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText('Finalize with a voted value:')).toBeNull();

    const qaRow = screen.getByTestId('finalize-row-qa');
    expect(within(qaRow).getByRole('button', { name: '8' })).toBeTruthy();
    fireEvent.click(within(qaRow).getByRole('button', { name: '5' }));
    fireEvent.click(screen.getByRole('button', { name: 'Finalize ticket: 3 + 5 = 8' }));
    expect(mockSocketEmit).toHaveBeenCalledWith('finalize_estimate', { qa: 5 });
  });

  it('does not emit when a disabled Advance Now is clicked', () => {
    renderTeams([mk('d1', 'developers', 3)], [mk('q1', 'qa', 5), mk('q2', 'qa', 8)]);
    fireEvent.click(screen.getByRole('button', { name: 'Advance Now (Host)' }));
    expect(mockSocketEmit).not.toHaveBeenCalledWith('advancePhaseNow', expect.anything());
  });

  it('enables Advance Now when teams agree on different values (D-05)', () => {
    renderTeams(
      [mk('d1', 'developers', 5), mk('d2', 'developers', 5)],
      [mk('q1', 'qa', 3)],
      { autoAdvance: true }, // WR-02: the promise only shows when auto-advance is on
    );
    expect(screen.getByText('Consensus Reached! Auto-advancing soon...')).toBeTruthy();
    expect(screen.queryByText('Finalize this ticket')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Advance Now (Host)' }));
    expect(mockSocketEmit).toHaveBeenCalledWith('advancePhaseNow', { lobbyId: 'lobby-1', playerId: 'host' });
  });

  // SC-1 gap closure / WR-02: agreement copy follows autoAdvance.
  describe('agreement copy follows autoAdvance (SC-1 gap closure)', () => {
    const dev = () => [mk('d1', 'developers', 5), mk('d2', 'developers', 5)];
    const qa = () => [mk('q1', 'qa', 3)];

    it('autoAdvance on shows the auto-advance promise', () => {
      renderTeams(dev(), qa(), { autoAdvance: true });
      expect(screen.getByText('Consensus Reached! Auto-advancing soon...')).toBeTruthy();
    });

    it.each([{ autoAdvance: false }, undefined])('autoAdvance off (%o) shows the neutral line', (settings) => {
      renderTeams(dev(), qa(), settings);
      expect(screen.getByText('Every team agreed. The host can advance.')).toBeTruthy();
      expect(screen.queryByText(/Auto-advancing/)).toBeNull();
      expect((screen.getByRole('button', { name: 'Advance Now (Host)' }) as HTMLButtonElement).disabled).toBe(false);
    });

    it.each([{ autoAdvance: true }, { autoAdvance: false }])('not agreed keeps the in-progress line (%o)', (settings) => {
      renderTeams([mk('d1', 'developers', 3), mk('d2', 'developers', 5)], qa(), { scaleType: 'fibonacci', ...settings });
      expect(screen.getByText('Team Discussion in Progress')).toBeTruthy();
      expect(screen.getByText('Advance Now unlocks when every team agrees.')).toBeTruthy();
    });

    it('announces the agreement line in a polite live region', () => {
      renderTeams(dev(), qa(), { autoAdvance: false });
      const region = screen.getByRole('status');
      expect(region.getAttribute('aria-live')).toBe('polite');
      expect(within(region).getByText('Every team agreed. The host can advance.')).toBeTruthy();
    });
  });
});

describe('Discussion host finalize when nobody gave a number', () => {
  beforeEach(() => {
    mockSocketEmit.mockClear();
  });

  // Spectator host; the only player voted '?'.
  function renderAllUnsure(estimationSettings?: unknown) {
    const host = { id: 'host', name: 'Host', team: 'spectators', avatar: 'paladin', isHost: true };
    const dev = { id: 'dev', name: 'Dev', team: 'developers', avatar: 'warrior', isHost: false, currentScore: '?', hasSubmittedScore: true };
    useGameState.setState({
      currentPlayer: host as any,
      currentLobby: {
        id: 'lobby-1',
        gamePhase: 'discussion',
        hostId: 'host',
        players: [host, dev],
        teams: { developers: [dev], qa: [], spectators: [host] },
        currentTicket: { id: 't1', title: 'TICKET-1', description: 'desc' },
        estimationSettings,
      } as any,
    });
    return render(<Discussion />);
  }

  it('offers the spectator host the deck and sends the pick', () => {
    renderAllUnsure({ scaleType: 'fibonacci' });
    expect(screen.getByTestId('agreement-badge-developers').textContent).toBe('All unsure');
    const row = screen.getByTestId('finalize-row-developers');
    fireEvent.click(within(row).getByRole('button', { name: '5' }));
    fireEvent.click(screen.getByRole('button', { name: /^Finalize ticket/ }));
    expect(mockSocketEmit).toHaveBeenCalledWith('finalize_estimate', { developers: 5 });
  });

  it('sends T-shirt sizes as their story points', () => {
    renderAllUnsure({ scaleType: 'tshirt' });
    const row = screen.getByTestId('finalize-row-developers');
    fireEvent.click(within(row).getByRole('button', { name: 'M (5pt)' }));
    fireEvent.click(screen.getByRole('button', { name: /^Finalize ticket/ }));
    expect(mockSocketEmit).toHaveBeenCalledWith('finalize_estimate', { developers: 5 });
  });

  it('offers only values the server accepts when the lobby has no settings', () => {
    renderAllUnsure(undefined);
    const row = screen.getByTestId('finalize-row-developers');
    const labels = within(row).getAllByRole('button').map((b) => b.textContent);
    expect(labels).toContain('55');
    expect(labels).not.toContain('0');
    expect(labels).not.toContain('89');
  });
});

describe('D-16: one ticket value when nobody voted', () => {
  beforeEach(() => {
    mockSocketEmit.mockClear();
  });

  it('shows one ticket row and emits { storyPoints }', () => {
    const host = { id: 'host', name: 'Host', team: 'spectators', avatar: 'paladin', isHost: true };
    const d1 = { id: 'd1', name: 'Dev', team: 'developers', avatar: 'warrior', isHost: false };
    const q1 = { id: 'q1', name: 'QA', team: 'qa', avatar: 'warrior', isHost: false };
    useGameState.setState({
      currentPlayer: host as any,
      currentLobby: {
        id: 'lobby-1',
        gamePhase: 'discussion',
        hostId: 'host',
        players: [host, d1, q1],
        teams: { developers: [d1], qa: [q1], spectators: [host] },
        currentTicket: { id: 't1', title: 'TICKET-1', description: 'desc' },
        estimationSettings: { scaleType: 'fibonacci' },
      } as any,
    });
    render(<Discussion />);
    const row = screen.getByTestId('finalize-row-ticket');
    fireEvent.click(within(row).getByRole('button', { name: '5' }));
    fireEvent.click(screen.getByRole('button', { name: 'Finalize ticket: 5' }));
    expect(mockSocketEmit).toHaveBeenCalledWith('finalize_estimate', { storyPoints: 5 });
    expect((screen.getByRole('button', { name: 'Advance Now (Host)' }) as HTMLButtonElement).disabled).toBe(true);
    // No agreement can ever unlock Advance Now here, so the hint points at the ticket row instead.
    expect(screen.getByText('No team is taking part. Finalize the ticket below.')).toBeTruthy();
    expect(screen.queryByText('Advance Now unlocks when every team agrees.')).toBeNull();
  });
});

describe('Discussion Jira link guard (WR-03)', () => {
  function renderWithBaseUrl(baseUrl: string) {
    const me = { id: 'p1', name: 'Me', team: 'developers', avatar: 'wizard', isHost: true };
    useGameState.setState({
      currentPlayer: me as any,
      currentLobby: {
        id: 'lobby-1',
        gamePhase: 'discussion',
        hostId: 'p1',
        players: [me],
        teams: { developers: [me], qa: [], spectators: [] },
        currentTicket: { id: 't1', title: 'TICKET-1', description: 'desc' },
        jiraSettings: { baseUrl },
      } as any,
    });
    render(<Discussion />);
  }

  it('links the ticket title for an https base URL', () => {
    renderWithBaseUrl('https://jira.example.com/browse/');
    const link = screen.getByRole('link', { name: 'TICKET-1' });
    expect(link.getAttribute('href')).toBe('https://jira.example.com/browse/TICKET-1');
  });

  it.each(['javascript:alert(1)//', 'data:text/html,hi', 'jira.example.com/browse/'])(
    'renders plain text for an unsafe base URL %s',
    (baseUrl) => {
      renderWithBaseUrl(baseUrl);
      expect(screen.queryByRole('link', { name: 'TICKET-1' })).toBeNull();
      expect(screen.getAllByText('TICKET-1').length).toBeGreaterThan(0);
    },
  );
});

describe('Discussion roster roles', () => {
  function seedRoster(viewerId: string) {
    const mk = (id: string, name: string) => ({
      id, name, team: 'developers', avatar: 'wizard', isHost: id === 'p1',
      currentScore: 5, hasSubmittedScore: true,
    });
    const players = [mk('p1', 'Host'), mk('p2', 'Bea'), mk('p3', 'Cy')];
    useGameState.setState({
      currentPlayer: players.find((p) => p.id === viewerId) as any,
      currentLobby: {
        id: 'lobby-1',
        gamePhase: 'discussion',
        hostId: 'p1',
        coHostIds: ['p2'],
        players,
        teams: { developers: players, qa: [], spectators: [] },
        currentTicket: { id: 't1', title: 'T', description: 'd' },
      } as any,
    });
    render(<Discussion />);
  }

  it('host sees badges and menus on other rows only', () => {
    seedRoster('p1');
    expect(screen.getAllByLabelText('Host').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Co-host')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Player actions for Bea' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Player actions for Cy' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Player actions for Host' })).toBeNull();
  });

  it('co-host sees badges but no menus', () => {
    seedRoster('p2');
    expect(screen.getByLabelText('Co-host')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Player actions for/ })).toBeNull();
  });
});

describe('WR-01: statuses come from the server roster (gap closure)', () => {
  const mk = (id: string, team: string, currentScore?: number | '?') => ({
    id, name: id, team, avatar: 'warrior', isHost: false,
    hasSubmittedScore: currentScore !== undefined,
    ...(currentScore !== undefined ? { currentScore } : {}),
  });
  const st = (status: string, value?: number, votedValues: number[] = []) => ({ status, ...(value !== undefined ? { value } : {}), votedValues });

  function renderWith(dev: ReturnType<typeof mk>[], qa: ReturnType<typeof mk>[], discussionStatus?: unknown) {
    const host = { id: 'host', name: 'Host', team: 'spectators', avatar: 'paladin', isHost: true };
    useGameState.setState({
      currentPlayer: host as any,
      currentLobby: {
        id: 'lobby-1',
        gamePhase: 'discussion',
        hostId: 'host',
        players: [host, ...dev, ...qa],
        teams: { developers: dev, qa, spectators: [host] },
        currentTicket: { id: 't1', title: 'TICKET-1', description: 'desc' },
        ...(discussionStatus ? { discussionStatus } : {}),
      } as any,
    });
    return render(<Discussion />);
  }

  it('renders the published statuses instead of the local computation', () => {
    renderWith(
      [mk('d1', 'developers', 3), mk('d2', 'developers', 5)],
      [],
      { ticketId: 't1', teamStatuses: { developers: st('agreed', 5, [5]), qa: st('absent') } },
    );
    expect(screen.getByTestId('agreement-badge-developers').textContent).toBe('Agreed: 5');
    expect((screen.getByRole('button', { name: 'Advance Now (Host)' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText('Finalize with a voted value:')).toBeNull();
  });

  it('deadlock case: QA absent on the roster shows no QA badge or finalize row despite a late joiner', () => {
    renderWith(
      [mk('d1', 'developers')],
      [mk('late', 'qa')],
      { ticketId: 't1', teamStatuses: { developers: st('skipped'), qa: st('absent') } },
    );
    expect(screen.queryByTestId('agreement-badge-qa')).toBeNull();
    expect(screen.queryByTestId('finalize-row-qa')).toBeNull();
  });

  it('ignores a status published for a different ticket', () => {
    renderWith(
      [mk('d1', 'developers', 3), mk('d2', 'developers', 5)],
      [],
      { ticketId: 'old', teamStatuses: { developers: st('agreed', 5, [5]), qa: st('absent') } },
    );
    expect(screen.getByTestId('agreement-badge-developers').textContent).toBe('Split');
  });
});

describe('Discussion hideObjectiveCard (WR-04)', () => {
  function seedDiscussion() {
    const me = { id: 'p1', name: 'Me', team: 'developers', avatar: 'wizard', isHost: true, currentScore: 8, hasSubmittedScore: true };
    useGameState.setState({
      currentPlayer: me as any,
      currentLobby: {
        id: 'lobby-1',
        gamePhase: 'discussion',
        hostId: 'p1',
        players: [me],
        teams: { developers: [me], qa: [], spectators: [] },
        currentTicket: { id: 't1', title: 'TICKET-1', description: 'desc' },
      } as any,
    });
  }

  it('shows the Current Objective card by default (Battle unchanged)', () => {
    seedDiscussion();
    render(<Discussion />);
    expect(screen.getByText('Current Objective')).toBeTruthy();
    expect(screen.getByText('Advance Now (Host)')).toBeTruthy();
  });

  it('hides only the objective card when hideObjectiveCard is set', () => {
    seedDiscussion();
    render(<Discussion hideObjectiveCard />);
    expect(screen.queryByText('Current Objective')).toBeNull();
    expect(screen.getByText('Team Discussion')).toBeTruthy();
    expect(screen.getByText('Advance Now (Host)')).toBeTruthy();
  });
});

describe('Discussion offline players (Phase 64)', () => {
  const mk = (id: string, team: string, currentScore?: number) => ({
    id,
    name: id,
    team,
    avatar: 'warrior',
    hasSubmittedScore: currentScore !== undefined,
    ...(currentScore !== undefined ? { currentScore } : {}),
  });
  const everyone = () => [
    mk('host', 'spectators'),
    mk('co', 'developers', 5),
    mk('voted', 'developers', 8),
    mk('quiet', 'developers'),
    mk('silent', 'qa'),
    mk('watcher', 'spectators'),
  ];

  function state(
    viewer: string,
    { offline = [] as string[], players = everyone() } = {},
  ) {
    useGameState.setState({
      currentPlayer: players.find((p) => p.id === viewer) as any,
      currentLobby: {
        id: 'lobby-1',
        gamePhase: 'discussion',
        hostId: 'host',
        coHostIds: ['co'],
        players,
        teams: {
          developers: players.filter((p) => p.team === 'developers'),
          qa: players.filter((p) => p.team === 'qa'),
          spectators: players.filter((p) => p.team === 'spectators'),
        },
        offlinePlayerIds: offline,
        currentTicket: { id: 't1', title: 'TICKET-1', description: 'desc' },
      } as any,
    });
  }

  /** The row holding a player's name. */
  const row = (name: string) =>
    (screen.queryByText(name, { selector: '.font-semibold .truncate' })?.closest('.justify-between') ?? null) as HTMLElement | null;
  const names = () => Array.from(document.querySelectorAll('.font-semibold')).map((e) => e.textContent!.replace('Co-host', '').trim());
  const summary = () => [
    screen.getByTestId('agreement-badge-developers').textContent,
    screen.getByTestId('agreement-badge-qa').textContent,
    screen.queryByTestId('vote-tally-developers')?.textContent ?? '',
    screen.queryByTestId('vote-tally-qa')?.textContent ?? '',
    screen.getByRole('status').textContent,
  ];

  beforeEach(() => toastInfo.mockClear());

  it('labels and dims an offline voter, keeping the row and value', () => {
    state('watcher', { offline: ['voted'] });
    render(<Discussion />);
    const voted = row('voted')!;
    expect(within(voted).getByText('Offline')).toBeTruthy();
    expect(within(voted).getByText('8')).toBeTruthy();
    expect(within(voted).getByText('voted').closest('.font-semibold')!.className).toContain('text-[#b0b0b0]');
    expect(voted.className).not.toMatch(/(^|\s)opacity-/);
    expect(within(voted).getByText('⚔️').className).toContain('opacity-50');
    for (const el of [within(voted).getByText('voted'), within(voted).getByText('Offline')]) {
      expect(el.closest('[class*="opacity-"]')).toBeNull();
    }
    expect(within(row('co')!).queryByText('Offline')).toBeNull();
    expect(voted.getAttribute('aria-label')).toBeNull();
    act(() => state('watcher'));
    expect(screen.queryByText('Offline')).toBeNull();
    expect(within(row('voted')!).getByText('voted').closest('.font-semibold')!.className).not.toContain('text-[#b0b0b0]');
  });

  it('lists offline non-voters after the voters, and nobody else', () => {
    state('watcher', { offline: ['quiet', 'silent', 'host'] });
    render(<Discussion />);
    expect(names()).toEqual(['co', 'voted', 'quiet', 'silent']);
    const quiet = row('quiet')!;
    expect(within(quiet).getByText('Offline')).toBeTruthy();
    expect(within(quiet).getByText('-').getAttribute('aria-hidden')).toBe('true');
    expect(within(quiet).getByText('no vote').className).toContain('sr-only');
    // Positioned, so the scrolling list clips the absolutely placed text.
    expect(within(quiet).getByText('no vote').parentElement!.className).toContain('relative');
  });

  // happy-dom lays nothing out; the browser spec measures the row itself.
  it('keeps a name on one line, so the value and the menu stay in the row', () => {
    state('host', { offline: ['quiet', 'silent'] });
    render(<Discussion />);
    for (const name of ['quiet', 'silent']) {
      const text = within(row(name)!).getByText(name);
      expect(text.className).toContain('truncate');
      const label = text.closest('.font-semibold')!;
      // The badge keeps its own shape and drops under the name when there is no room.
      expect(label.className).toContain('flex-wrap');
      expect(text.closest('[data-testid="listed-name"]')!.className).toContain('max-w-full');
      expect(label.parentElement!.parentElement!.className).toContain('min-w-0');
    }
  });

  it('does not list online players without a vote', () => {
    state('watcher');
    render(<Discussion />);
    expect(names()).toEqual(['co', 'voted']);
  });

  it('counts the extra rows in no tally, status or agreement', () => {
    state('watcher');
    render(<Discussion />);
    const before = summary();
    act(() => state('watcher', { offline: ['quiet', 'silent'] }));
    expect(row('quiet')).not.toBeNull();
    expect(summary()).toEqual(before);
  });

  it('a team without votes shows the empty text and the offline row', () => {
    state('watcher', { offline: ['silent'] });
    render(<Discussion />);
    expect(screen.getByText('No votes submitted yet')).toBeTruthy();
    expect(row('silent')).not.toBeNull();
  });

  it('marks the lists that can take focus', () => {
    state('host', { offline: ['quiet'] });
    render(<Discussion />);
    const lists = document.querySelectorAll('[data-player-list]');
    expect(lists).toHaveLength(3);
    lists.forEach((l) => expect(l.getAttribute('tabindex')).toBe('-1'));
  });

  describe.each(['host', 'co'])('viewer %s', (viewer) => {
    function askAboutQuiet() {
      state(viewer, { offline: ['quiet'] });
      const view = render(
        <StrictMode>
          <Discussion />
        </StrictMode>,
      );
      const button = screen.getByRole('button', { name: 'Player actions for quiet' });
      button.focus();
      fireEvent.keyDown(button, { key: 'Enter' });
      fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from game' }));
      expect(screen.getByRole('alertdialog')).toBeTruthy();
      return view;
    }

    it('the player returns: the dialog closes, the row goes, one toast', () => {
      askAboutQuiet();
      mockEmit.mockClear();
      act(() => state(viewer));
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(row('quiet')).toBeNull();
      expect(toastInfo).toHaveBeenCalledTimes(1);
      expect(toastInfo).toHaveBeenCalledWith('quiet is back online.', { id: 'game-error-target_online' });
      expect(mockEmit).not.toHaveBeenCalled();
    });

    it.each([
      { list: 'still', offline: ['quiet'] },
      { list: 'no longer', offline: [] },
    ])('somebody else removes the player ($list listed offline): no toast, no row', ({ offline }) => {
      askAboutQuiet();
      act(() => state(viewer, { offline, players: everyone().filter((p) => p.id !== 'quiet') }));
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(row('quiet')).toBeNull();
      expect(toastInfo).not.toHaveBeenCalled();
    });

    it('the panel unmounts: no toast, and no row is left', () => {
      const { unmount } = askAboutQuiet();
      unmount();
      expect(toastInfo).not.toHaveBeenCalled();
      act(() => state(viewer));
      render(<Discussion />);
      expect(row('quiet')).toBeNull();
    });
  });

  it('without an open question the row goes at once, without a toast', () => {
    state('host', { offline: ['quiet'] });
    render(<Discussion />);
    act(() => state('host'));
    expect(row('quiet')).toBeNull();
    expect(toastInfo).not.toHaveBeenCalled();
  });
});
