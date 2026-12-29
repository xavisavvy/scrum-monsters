import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useState } from 'react';
import { render, screen, fireEvent, waitFor, within, act, createEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { PhoneLobby, type LobbyTabId } from './PhoneLobby';
import { LobbyMenu } from './LobbyMenu';
import { Lobby } from '../Lobby';

const { emit, scene, socket } = vi.hoisted(() => ({
  emit: vi.fn(),
  scene: { active: [] as boolean[] },
  socket: { on: vi.fn(), off: vi.fn() },
}));

vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector?: (s: unknown) => unknown) => {
    const state = { emit, socket };
    return selector ? selector(state) : state;
  },
}));

// WebGL is not available here: record what the lobby asks of the scene.
vi.mock('../TavernScene', () => ({
  TavernScene: ({ active }: { active: boolean }) => {
    scene.active.push(active);
    return null;
  },
}));
vi.mock('@/lib/hooks/useLobbyTheme', () => ({ useLobbyTheme: () => {} }));

function Frame({ tavern }: { tavern?: React.ReactNode }) {
  const [tab, setTab] = useState<LobbyTabId>('party');
  return (
    <PhoneLobby
      tab={tab}
      onTabChange={setTab}
      header={<h1>Phone check</h1>}
      countsLine="4/32 players, 2 tickets"
      party={<p>party part</p>}
      tickets={<p>tickets part</p>}
      invite={<p>invite part</p>}
      tavern={tavern}
      bar={<button type="button">bar button</button>}
      menu={<span>menu part</span>}
    />
  );
}

const tabNames = () => screen.getAllByRole('tab').map((t) => t.textContent);

describe('PhoneLobby', () => {
  it('has no Tavern tab until it is given a tavern', () => {
    const { rerender } = render(<Frame />);
    expect(tabNames()).toEqual(['Party', 'Tickets', 'Invite']);
    rerender(<Frame tavern={<p>tavern part</p>} />);
    expect(tabNames()).toEqual(['Party', 'Tickets', 'Invite', 'Tavern']);
  });

  it('arrow keys move between the tabs', async () => {
    render(<Frame />);
    const party = screen.getByRole('tab', { name: 'Party' });
    party.focus();
    fireEvent.keyDown(party, { key: 'ArrowRight' });
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Tickets' })).toHaveFocus());
    expect(screen.getByRole('tab', { name: 'Tickets' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('tickets part')).toBeTruthy();
    expect(screen.queryByText('party part')).toBeNull();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Tickets' }), { key: 'ArrowLeft' });
    await waitFor(() => expect(party).toHaveFocus());
    expect(screen.getByText('party part')).toBeTruthy();
  });

  it('marks the shell, the tutorial targets and the bar', () => {
    render(<Frame />);
    expect(document.querySelector('[data-phone-shell]')).not.toBeNull();
    expect(document.querySelector('[data-hint-target="lobby-welcome"]')).toHaveTextContent('Phone check');
    expect(document.querySelector('[data-hint-target="lobby-invite"]')).toBe(screen.getByRole('tab', { name: 'Invite' }));
    expect(within(screen.getByTestId('phone-bar')).getByRole('button', { name: 'bar button' })).toBeTruthy();
  });

  it('never floats anything over the content', () => {
    expect(readFileSync(join(__dirname, 'phone-lobby.css'), 'utf-8')).not.toMatch(/position:\s*fixed/);
  });
});

describe('PhoneLobby tavern panel and dots', () => {
  it('hides the panel without display none while another tab is open', () => {
    render(<Frame tavern={<p>tavern part</p>} />);
    const panel = screen.getByText('tavern part').closest('[role="tabpanel"]') as HTMLElement;
    expect(panel).not.toHaveAttribute('hidden');
    expect(panel.style.display).toBe('');
    expect(panel.style.visibility).toBe('hidden');
    expect(panel).toHaveAttribute('inert');
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Tavern' }), { button: 0 });
    expect(panel.style.visibility).toBe('visible');
    expect(panel).not.toHaveAttribute('inert');
  });

  it('marks a closed tab that has changes, and tells a screen reader', () => {
    render(
      <PhoneLobby
        tab="party"
        onTabChange={() => {}}
        header={null}
        countsLine=""
        party={null}
        tickets={null}
        invite={null}
        bar={null}
        menu={null}
        dots={new Set<LobbyTabId>(['party', 'tickets'])}
      />,
    );
    expect(screen.getByRole('tab', { name: 'Tickets new changes' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Party' })).toBeTruthy();
    expect(document.querySelectorAll('.phone-lobby-dot')).toHaveLength(1);
  });
});

describe('the phone lobby in the Lobby', () => {
  const media = new Map<string, Set<() => void>>();
  const realMatchMedia = window.matchMedia;

  beforeEach(() => {
    emit.mockClear();
    scene.active.length = 0;
    media.clear();
    // A phone, upright.
    window.matchMedia = ((query: string) => {
      const listeners = media.get(query) ?? new Set<() => void>();
      media.set(query, listeners);
      return {
        matches: true,
        media: query,
        addEventListener: (_: string, fn: () => void) => listeners.add(fn),
        removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
      };
    }) as any;
    seed('p2');
    useGameState.setState((s: any) => ({
      currentLobby: {
        ...s.currentLobby,
        name: 'Phone check',
        tickets: [],
        teams: { developers: [], qa: [], spectators: [] },
      },
    }));
  });

  afterEach(() => {
    window.matchMedia = realMatchMedia;
  });

  /** Frames run for a moment, then we count what was sent while they did. */
  async function sends(): Promise<number> {
    const count = () => emit.mock.calls.filter(([event]) => event === 'lobby_player_pos').length;
    await act(() => new Promise((resolve) => setTimeout(resolve, 80)));
    const before = count();
    await act(() => new Promise((resolve) => setTimeout(resolve, 80)));
    return count() - before;
  }

  async function holdRight() {
    render(<Lobby />);
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Tavern' }), { button: 0 });
    const area = document.querySelector('.phone-tavern-scene > div') as HTMLElement;
    Object.defineProperty(area, 'clientWidth', { value: 2000 });
    const right = screen.getByRole('button', { name: 'Walk right' });
    const press = createEvent.pointerDown(right);
    fireEvent(right, press);
    expect(await sends()).toBeGreaterThan(0);
  }

  it('asks for taps, never clicks', () => {
    const { unmount } = render(<Lobby />);
    expect(screen.getByRole('button', { name: 'Not ready - tap to ready up' })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/click/i);
    unmount();

    // The host may rename the lobby: the desktop heading says to click it.
    seed('host');
    useGameState.setState((s: any) => ({
      currentLobby: { ...s.currentLobby, name: 'Phone check', tickets: [], teams: { developers: [], qa: [], spectators: [] } },
    }));
    render(<Lobby />);
    expect(screen.getByTitle('Tap to edit lobby name')).toBeTruthy();
    expect(document.querySelector('[title*="lick"]')).toBeNull();
    expect(document.body.textContent).not.toMatch(/click/i);
  });

  it('draws the scene only while the Tavern is open', () => {
    render(<Lobby />);
    expect(scene.active.at(-1)).toBe(false);
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Tavern' }), { button: 0 });
    expect(scene.active.at(-1)).toBe(true);
  });

  it.each([
    [
      'another tab is opened',
      () => fireEvent.mouseDown(screen.getByRole('tab', { name: 'Party' }), { button: 0 }),
    ],
    ['the phone is turned', () => media.get('(orientation: portrait)')!.forEach((fn) => fn())],
    [
      'the page is hidden',
      () => {
        const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
        document.dispatchEvent(new Event('visibilitychange'));
        visibility.mockRestore();
      },
    ],
    ['the page is left', () => window.dispatchEvent(new Event('pagehide'))],
  ])('lets go of a held direction when %s', async (_name, leave) => {
    await holdRight();
    act(() => {
      leave();
    });
    expect(await sends()).toBe(0);
  });
});

function seed(viewerId: string) {
  useGameState.setState({
    currentPlayer: { id: viewerId, name: viewerId } as any,
    currentLobby: { id: 'l', hostId: 'host', coHostIds: ['co'], players: [], gamePhase: 'lobby' } as any,
  });
}

function menuRows(): string[] {
  fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
  const dialog = screen.getByRole('dialog');
  return within(dialog)
    .getAllByRole('button')
    .map((b) => b.textContent ?? '')
    .filter((text) => text !== 'Close');
}

describe('LobbyMenu', () => {
  const onLobbySettings = vi.fn();
  beforeEach(() => onLobbySettings.mockClear());

  it.each(['host', 'co'])('%s: lobby settings, sound, settings', (viewer) => {
    seed(viewer);
    render(<LobbyMenu onLobbySettings={onLobbySettings} />);
    expect(menuRows()).toEqual(['Lobby settings', 'Sound on', 'Settings']);
  });

  it('player: no lobby settings, and reads that the music is stopped', () => {
    seed('p2');
    render(<LobbyMenu onLobbySettings={onLobbySettings} />);
    expect(menuRows()).toEqual(['Sound on', 'Settings']);
    expect(screen.getByText('Music stopped')).toBeTruthy();
  });

  it('Change character is first, for everyone', async () => {
    seed('p2');
    const onChangeCharacter = vi.fn();
    render(<LobbyMenu onLobbySettings={onLobbySettings} onChangeCharacter={onChangeCharacter} />);
    expect(menuRows()).toEqual(['Change character', 'Sound on', 'Settings']);
    fireEvent.click(screen.getByRole('button', { name: 'Change character' }));
    await waitFor(() => expect(onChangeCharacter).toHaveBeenCalledTimes(1));
  });

  it('Lobby settings closes the menu, then opens the settings', async () => {
    seed('host');
    render(<LobbyMenu onLobbySettings={onLobbySettings} />);
    menuRows();
    fireEvent.click(screen.getByRole('button', { name: 'Lobby settings' }));
    await waitFor(() => expect(onLobbySettings).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe.each([
  { where: 'desktop', phone: false },
  { where: 'phone', phone: true },
])('offline players in the $where lobby (Phase 64)', ({ phone }) => {
  const realMatchMedia = window.matchMedia;
  const mk = (id: string, team: string, avatar: string) => ({ id, name: id, team, avatar, level: 1 });
  const players = [
    mk('host', 'developers', 'warrior'),
    mk('viewer', 'developers', 'wizard'),
    mk('dev', 'developers', 'ranger'),
    mk('co', 'qa', 'cleric'),
    mk('co2', 'qa', 'cleric'),
    mk('tester', 'qa', 'rogue'),
    mk('watcher', 'spectators', 'paladin'),
  ];

  function state(offline: string[], viewer = 'viewer') {
    useGameState.setState({
      currentPlayer: players.find((p) => p.id === viewer) as any,
      currentLobby: {
        id: 'l',
        name: 'Offline check',
        hostId: 'host',
        coHostIds: ['co', 'co2'],
        players,
        teams: {
          developers: players.filter((p) => p.team === 'developers'),
          qa: players.filter((p) => p.team === 'qa'),
          spectators: players.filter((p) => p.team === 'spectators'),
        },
        tickets: [],
        gamePhase: 'lobby',
        offlinePlayerIds: offline,
      } as any,
    });
  }

  beforeEach(() => {
    window.matchMedia = ((query: string) => ({
      matches: phone,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as any;
  });
  afterEach(() => {
    window.matchMedia = realMatchMedia;
  });

  const nameOf = (id: string) => screen.getByText(id, { selector: '.truncate' });
  /** The chip or list row around a name. */
  const rowOf = (id: string) =>
    nameOf(id).closest(phone ? '[data-testid="lobby-player-row"]' : '.rounded-lg') as HTMLElement;

  it('shows Offline under offline developers, QA and spectators only, until they reconnect', () => {
    state(['dev', 'tester', 'watcher']);
    render(<Lobby />);
    for (const id of ['dev', 'tester', 'watcher']) {
      const row = rowOf(id);
      const label = within(row).getByText('Offline');
      const name = nameOf(id);
      expect(name.closest('[data-testid="listed-name"]')!.parentElement!.className).toContain('text-[#b0b0b0]');
      expect(label.parentElement!.className).toContain('min-w-[84px]');
      expect(label.parentElement!.contains(name)).toBe(true);
      expect(label.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
      expect(row.className).not.toMatch(/(^|\s)opacity-/);
      expect(row.getAttribute('aria-label')).toBeNull();
      for (const el of [name, label]) expect(el.closest('[class*=" opacity-"], [class^="opacity-"]')).toBeNull();
      expect(row.querySelector('.opacity-50')!.querySelector('[title]')).not.toBeNull();
    }
    for (const id of ['host', 'viewer', 'co']) {
      expect(within(rowOf(id)).queryByText('Offline')).toBeNull();
      expect(rowOf(id).querySelector('.opacity-50')).toBeNull();
    }
    act(() => state([]));
    expect(screen.queryByText('Offline')).toBeNull();
    expect(nameOf('dev').closest('[data-testid="listed-name"]')!.parentElement!.className).not.toContain('text-[#b0b0b0]');
  });

  it('gives a co-host the menu on offline players, and marks the lists', () => {
    state(['dev'], 'co');
    render(<Lobby />);
    expect(screen.getAllByRole('button', { name: /^Player actions for / })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Player actions for dev' })).toBeTruthy();
    const roster = rowOf('dev').closest('[data-player-list]') as HTMLElement;
    expect(roster.getAttribute('tabindex')).toBe('-1');
    const all = roster.parentElement!.closest('[data-player-list]') as HTMLElement;
    expect(all.getAttribute('tabindex')).toBe('-1');
    expect(all.contains(rowOf('watcher'))).toBe(true);
  });

  if (phone) {
    it('shortens the badge of an offline co-host only', () => {
      state(['co']);
      render(<Lobby />);
      expect(within(rowOf('co')).getByLabelText('Co-host').textContent).toBe('+');
      expect(within(rowOf('co2')).getByLabelText('Co-host').textContent).toBe('Co-host');
    });
  }
});
