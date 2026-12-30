import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { PlayerActionsMenu } from './PlayerActionsMenu';

const mockEmit = vi.fn();
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: () => ({ emit: mockEmit }),
}));

const toastInfo = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { info: toastInfo } }));

const ignoreTapsBriefly = vi.hoisted(() => vi.fn());
vi.mock('@/lib/utils/ignoreTaps', () => ({ ignoreTapsBriefly }));

let mockIsMobile = false;
vi.mock('@/hooks/use-is-mobile', () => ({ useIsMobile: () => mockIsMobile }));

const bea = { id: 'bea', name: 'Bea' };

function seed(viewerId: string, extra: Record<string, unknown> = {}) {
  useGameState.setState({
    currentPlayer: { id: viewerId, name: viewerId } as any,
    currentLobby: {
      id: 'l',
      hostId: 'host',
      coHostIds: [],
      offlinePlayerIds: [],
      players: [],
      ...extra,
    } as any,
  });
}

// Radix triggers open on pointerdown (pointer events), keydown works in happy-dom.
function openMenu() {
  const btn = screen.getByRole('button', { name: 'Player actions for Bea' });
  btn.focus();
  fireEvent.keyDown(btn, { key: 'Enter' });
}

describe('PlayerActionsMenu', () => {
  beforeEach(() => {
    mockEmit.mockClear();
    mockIsMobile = false;
    toastInfo.mockClear();
  });

  it.each([
    { where: 'desktop', mobile: false, red: true },
    { where: 'a phone', mobile: true, red: false },
  ])('the Remove co-host confirm is red on desktop only ($where)', ({ mobile, red }) => {
    mockIsMobile = mobile;
    seed('host', { coHostIds: ['bea'] });
    render(<PlayerActionsMenu player={bea} />);
    openMenu();
    fireEvent.click(screen.getByText('Remove co-host'));
    const confirm = screen.getByRole('button', { name: 'Remove co-host' });
    expect(confirm.classList.contains('bg-jrpg-btn-danger')).toBe(red);
  });

  it.each([
    { button: 'Remove player', mobile: true, times: 1 },
    { button: 'Cancel', mobile: true, times: 1 },
    { button: 'Remove player', mobile: false, times: 0 },
    { button: 'Cancel', mobile: false, times: 0 },
  ])('$button guards against a double tap on phones only (phone: $mobile)', ({ button, mobile, times }) => {
    ignoreTapsBriefly.mockClear();
    mockIsMobile = mobile;
    seed('host', { offlinePlayerIds: ['bea'], players: [bea], gamePhase: 'lobby' });
    render(<PlayerActionsMenu player={bea} />);
    openMenu();
    fireEvent.click(screen.getByText('Remove from game'));
    fireEvent.click(screen.getByRole('button', { name: button }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(ignoreTapsBriefly).toHaveBeenCalledTimes(times);
  });

  it('host sees the trigger and both items', () => {
    seed('host');
    render(<PlayerActionsMenu player={bea} />);
    openMenu();
    expect(screen.getByText('Make host')).toBeTruthy();
    expect(screen.getByText('Make co-host')).toBeTruthy();
  });

  it('renders nothing for co-host, ordinary player and own row', () => {
    seed('c1', { coHostIds: ['c1'] });
    const a = render(<PlayerActionsMenu player={bea} />);
    expect(a.container.innerHTML).toBe('');
    a.unmount();
    seed('p2');
    const b = render(<PlayerActionsMenu player={bea} />);
    expect(b.container.innerHTML).toBe('');
    b.unmount();
    seed('host');
    const c = render(<PlayerActionsMenu player={{ id: 'host', name: 'Me' }} />);
    expect(c.container.innerHTML).toBe('');
  });

  it('Make co-host emits immediately', () => {
    seed('host');
    render(<PlayerActionsMenu player={bea} />);
    openMenu();
    fireEvent.click(screen.getByText('Make co-host'));
    expect(mockEmit).toHaveBeenCalledWith('add_co_host', { targetPlayerId: 'bea' });
  });

  it('Remove co-host confirms, Cancel emits nothing', () => {
    seed('host', { coHostIds: ['bea'] });
    render(<PlayerActionsMenu player={bea} />);
    openMenu();
    fireEvent.click(screen.getByText('Remove co-host'));
    expect(screen.getByText('Remove Bea as co-host?')).toBeTruthy();
    expect(screen.getByText('They will lose the host controls they were given. They stay in the game.')).toBeTruthy();
    fireEvent.click(screen.getByText('Cancel'));
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it('Remove co-host confirm emits remove_co_host', () => {
    seed('host', { coHostIds: ['bea'] });
    render(<PlayerActionsMenu player={bea} />);
    openMenu();
    fireEvent.click(screen.getByText('Remove co-host'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove co-host' }));
    expect(mockEmit).toHaveBeenCalledWith('remove_co_host', { targetPlayerId: 'bea' });
  });

  it('Make host confirms then emits transfer_host; Escape emits nothing', () => {
    seed('host');
    render(<PlayerActionsMenu player={bea} />);
    openMenu();
    fireEvent.click(screen.getByText('Make host'));
    expect(screen.getByText('Make Bea the host?')).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
    expect(mockEmit).not.toHaveBeenCalled();
    openMenu();
    fireEvent.click(screen.getByText('Make host'));
    fireEvent.click(screen.getByRole('button', { name: 'Make host' }));
    expect(mockEmit).toHaveBeenCalledWith('transfer_host', { targetPlayerId: 'bea' });
  });

  it('offline player: items disabled with Offline hint', () => {
    seed('host', { offlinePlayerIds: ['bea'] });
    render(<PlayerActionsMenu player={bea} />);
    openMenu();
    expect(screen.getByText('Offline')).toBeTruthy();
    const item = screen.getByText('Make co-host');
    expect(item.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(item);
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it('menu and dialog clicks do not reach the chip behind the menu', () => {
    seed('host');
    const onChipClick = vi.fn();
    const onChipPointerDown = vi.fn();
    render(
      <div onClick={onChipClick} onPointerDown={onChipPointerDown}>
        <PlayerActionsMenu player={bea} />
      </div>,
    );
    openMenu();
    fireEvent.pointerDown(screen.getByText('Make host'));
    fireEvent.click(screen.getByText('Make host'));
    fireEvent.click(screen.getByText('Cancel'));
    openMenu();
    fireEvent.click(screen.getByText('Make co-host'));
    expect(onChipClick).not.toHaveBeenCalled();
    expect(onChipPointerDown).not.toHaveBeenCalled();
    expect(mockEmit).toHaveBeenCalledWith('add_co_host', { targetPlayerId: 'bea' });
  });
});

describe('PlayerActionsMenu: Remove from game (Phase 64)', () => {
  const player = (id: string) => ({ id, name: id === 'bea' ? 'Bea' : id });

  /** A Battle lobby with everyone in it. */
  function state(
    viewerId: string,
    {
      offline = ['bea'],
      coHosts = ['c1', 'c2'],
      phase = 'lobby',
      mode = 'battle',
      ids = ['host', 'c1', 'c2', 'bea', 'p2'],
    } = {},
  ) {
    seed(viewerId, {
      gameMode: mode,
      gamePhase: phase,
      coHostIds: coHosts,
      offlinePlayerIds: offline,
      players: ids.map(player),
    });
  }

  const trigger = () => screen.queryByRole('button', { name: 'Player actions for Bea' });

  /** The menu's rows in order: header, items (disabled ones marked) and separators. */
  function menuRows() {
    return Array.from(screen.getByRole('menu').children).map((el) => {
      if (el.getAttribute('role') === 'separator') return '---';
      const off = el.getAttribute('aria-disabled') === 'true' ? ' (disabled)' : '';
      return `${el.textContent}${off}`;
    });
  }

  function askToRemove() {
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from game' }));
  }

  describe('who sees what', () => {
    it.each([
      { row: 'host, online player', viewer: 'host', offline: [], coHosts: [], items: ['Make host', 'Make co-host'] },
      { row: 'host, online co-host', viewer: 'host', offline: [], coHosts: ['bea'], items: ['Make host', 'Remove co-host'] },
      {
        row: 'host, offline player',
        viewer: 'host',
        offline: ['bea'],
        coHosts: [],
        items: ['Offline', 'Make host (disabled)', 'Make co-host (disabled)', '---', 'Remove from game'],
      },
      {
        row: 'host, offline co-host',
        viewer: 'host',
        offline: ['bea'],
        coHosts: ['bea'],
        items: ['Offline', 'Make host (disabled)', 'Remove co-host (disabled)', '---', 'Remove from game'],
      },
      { row: 'co-host, offline player', viewer: 'c1', offline: ['bea'], coHosts: ['c1'], items: ['Offline', 'Remove from game'] },
    ])('$row', ({ viewer, offline, coHosts, items }) => {
      state(viewer, { offline, coHosts });
      render(<PlayerActionsMenu player={bea} />);
      openMenu();
      expect(menuRows()).toEqual(items);
    });

    it.each([
      { row: 'co-host, offline host', viewer: 'c1', target: 'host', offline: ['host'] },
      { row: 'co-host, offline co-host', viewer: 'c1', target: 'c2', offline: ['c2'] },
      { row: 'co-host, online player', viewer: 'c1', target: 'bea', offline: [] },
      { row: 'co-host, online host', viewer: 'c1', target: 'host', offline: [] },
      { row: 'co-host, own row', viewer: 'c1', target: 'c1', offline: ['c1'] },
      { row: 'player, offline player', viewer: 'p2', target: 'bea', offline: ['bea'] },
      { row: 'spectator without a role, offline player', viewer: 'p2', target: 'bea', offline: ['bea'] },
    ])('no button: $row', ({ viewer, target, offline }) => {
      state(viewer, { offline });
      const { container } = render(<PlayerActionsMenu player={player(target)} />);
      expect(container.innerHTML).toBe('');
    });

    it('the remove item is at least 44px tall and not red', () => {
      state('host');
      render(<PlayerActionsMenu player={bea} />);
      openMenu();
      const item = screen.getByRole('menuitem', { name: 'Remove from game' });
      expect(item.className).toContain('min-h-[44px]');
      expect(item.className).not.toMatch(/red|danger|destructive/);
    });

    it.each(['battle', 'scoring', 'reveal'])('is missing in the Battle phase %s', (phase) => {
      state('c1', { phase });
      const coHost = render(<PlayerActionsMenu player={bea} />);
      expect(coHost.container.innerHTML).toBe('');
      coHost.unmount();
      state('host', { phase });
      render(<PlayerActionsMenu player={bea} />);
      openMenu();
      expect(screen.queryByText('Remove from game')).toBeNull();
    });

    it.each([
      { mode: 'battle', phase: 'discussion' },
      { mode: 'simple', phase: 'battle' },
    ])('is there in $mode mode, phase $phase', ({ mode, phase }) => {
      state('c1', { mode, phase });
      render(<PlayerActionsMenu player={bea} />);
      openMenu();
      expect(screen.getByRole('menuitem', { name: 'Remove from game' })).toBeTruthy();
    });
  });

  describe('the question', () => {
    it.each([
      { item: 'Remove from game', offline: ['bea'], coHosts: [], title: 'Remove Bea?', action: 'Remove player' },
      { item: 'Make host', offline: [], coHosts: [], title: 'Make Bea the host?', action: 'Make host' },
      { item: 'Remove co-host', offline: [], coHosts: ['bea'], title: 'Remove Bea as co-host?', action: 'Remove co-host' },
    ])('$item: the question reads the same while it closes', ({ item, offline, coHosts, title, action }) => {
      // happy-dom runs no animations. Give the dialog one, so it stays while closing.
      const real = window.getComputedStyle.bind(window);
      const styles = vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
        const style = real(el, pseudo);
        // Read live: Radix keeps the object and asks again when it closes.
        return el.hasAttribute('data-state')
          ? new Proxy(style, {
              get: (target, key) =>
                key === 'animationName' ? el.getAttribute('data-state') : Reflect.get(target, key),
            })
          : style;
      });
      try {
        for (const press of [action, 'Cancel']) {
          state('host', { offline, coHosts });
          const view = render(<PlayerActionsMenu player={bea} />);
          openMenu();
          fireEvent.click(screen.getByRole('menuitem', { name: item }));
          const dialog = screen.getByRole('alertdialog');
          const asked = dialog.innerHTML.replaceAll('data-state="open"', 'data-state="closed"');
          fireEvent.click(screen.getByRole('button', { name: press }));
          expect(dialog.getAttribute('data-state')).toBe('closed');
          expect(dialog.isConnected).toBe(true);
          expect(dialog.textContent).toContain(title);
          expect(dialog.innerHTML.replaceAll('data-state="open"', 'data-state="closed"')).toBe(asked);
          view.unmount();
        }
      } finally {
        styles.mockRestore();
      }
    });

    it('choosing the item asks and sends nothing', () => {
      state('c1');
      render(<PlayerActionsMenu player={bea} />);
      askToRemove();
      expect(screen.getByRole('heading', { name: 'Remove Bea?' }).className).toContain('break-words');
      expect(
        screen.getByText(
          'They can rejoin with the invite link or code. Their votes and any co-host role are not kept.',
        ),
      ).toBeTruthy();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
      expect(mockEmit).not.toHaveBeenCalled();
    });

    it.each(['Cancel', 'Escape'])('%s sends nothing', (how) => {
      state('c1');
      render(<PlayerActionsMenu player={bea} />);
      askToRemove();
      if (how === 'Cancel') fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      else fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(mockEmit).not.toHaveBeenCalled();
    });

    it('Remove player sends once, closes at once and leaves the button', () => {
      state('c1');
      render(<PlayerActionsMenu player={bea} />);
      askToRemove();
      fireEvent.click(screen.getByRole('button', { name: 'Remove player' }));
      expect(mockEmit).toHaveBeenCalledTimes(1);
      expect(mockEmit).toHaveBeenCalledWith('remove_player', { targetPlayerId: 'bea' });
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(trigger()).toBeTruthy();
      expect(toastInfo).not.toHaveBeenCalled();
    });

    it.each([
      { where: 'desktop', mobile: false, red: true },
      { where: 'a phone', mobile: true, red: false },
    ])('the confirm button is red on desktop only ($where)', ({ mobile, red }) => {
      mockIsMobile = mobile;
      state('host');
      render(<PlayerActionsMenu player={bea} />);
      askToRemove();
      const confirm = screen.getByRole('button', { name: 'Remove player' });
      expect(confirm.classList.contains('bg-jrpg-btn-danger')).toBe(red);
      expect(confirm.className).toContain('min-h-[44px]');
    });

    it.each(['host', 'c1'])('closes with one toast when the player returns (viewer %s)', (viewer) => {
      state(viewer);
      render(
        <StrictMode>
          <PlayerActionsMenu player={bea} />
        </StrictMode>,
      );
      askToRemove();
      act(() => state(viewer, { offline: [] }));
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(toastInfo).toHaveBeenCalledTimes(1);
      expect(toastInfo).toHaveBeenCalledWith('Bea is back online.', { id: 'game-error-target_online' });
      expect(mockEmit).not.toHaveBeenCalled();
      act(() => state(viewer));
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });

    it.each([
      { why: 'the viewer loses the co-host role', next: { coHosts: [] } },
      { why: 'the fight starts', next: { phase: 'battle' } },
    ])('closes without a toast when $why', ({ next }) => {
      state('c1');
      render(<PlayerActionsMenu player={bea} />);
      askToRemove();
      act(() => state('c1', next));
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(toastInfo).not.toHaveBeenCalled();
      expect(mockEmit).not.toHaveBeenCalled();
    });

    it('reports the remove question opening and closing', () => {
      state('c1');
      const onChange = vi.fn();
      // A new callback on every render must not report anything by itself.
      const view = () => <PlayerActionsMenu player={bea} onRemoveConfirmChange={(o) => onChange(o)} />;
      const { rerender } = render(view());
      askToRemove();
      rerender(view());
      expect(onChange.mock.calls).toEqual([[true]]);
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(onChange.mock.calls).toEqual([[true], [false]]);
    });

    it('reports closed when the menu unmounts', () => {
      state('c1');
      const onChange = vi.fn();
      const { unmount } = render(<PlayerActionsMenu player={bea} onRemoveConfirmChange={onChange} />);
      askToRemove();
      unmount();
      expect(onChange.mock.calls).toEqual([[true], [false]]);
      expect(toastInfo).not.toHaveBeenCalled();
    });

    it('never reports the other two questions', () => {
      state('host', { offline: [], coHosts: ['bea'] });
      const onChange = vi.fn();
      const { unmount } = render(<PlayerActionsMenu player={bea} onRemoveConfirmChange={onChange} />);
      for (const item of ['Make host', 'Remove co-host']) {
        openMenu();
        fireEvent.click(screen.getByRole('menuitem', { name: item }));
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      }
      unmount();
      expect(onChange).not.toHaveBeenCalled();
    });

    it('a co-host with the menu open: menu and button go, and the page stays clickable', async () => {
      state('c1');
      render(<PlayerActionsMenu player={bea} />);
      openMenu();
      act(() => state('c1', { offline: [] }));
      expect(screen.queryByRole('menu')).toBeNull();
      expect(trigger()).toBeNull();
      await waitFor(() => expect(document.body.style.pointerEvents).not.toBe('none'));
      expect(toastInfo).not.toHaveBeenCalled();
    });
  });

  describe('focus', () => {
    /** A list with one row per player, like the lobby's team lists. */
    function List() {
      const players = useGameState((s) => s.currentLobby?.players ?? []);
      return (
        <>
          <input aria-label="elsewhere" />
          <div data-player-list tabIndex={-1} data-testid="list">
            {players
              .filter((p) => p.id === 'bea')
              .map((p) => (
                <PlayerActionsMenu key={p.id} player={p} />
              ))}
          </div>
        </>
      );
    }
    const removeBea = () => act(() => state('c1', { ids: ['host', 'c1'], offline: [] }));
    const bringBeaBack = () => act(() => state('c1', { offline: [] }));
    const list = () => screen.getByTestId('list');
    const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 20)));

    it('returns to the button after Cancel', async () => {
      state('c1');
      render(<List />);
      askToRemove();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      await settle();
      await waitFor(() => expect(document.activeElement).toBe(trigger()));
    });

    const holders = {
      button: () => trigger()!.focus(),
      menu: () => {
        openMenu();
        expect(screen.getByRole('menu').contains(document.activeElement)).toBe(true);
      },
      dialog: () => {
        askToRemove();
        expect(screen.getByRole('alertdialog').contains(document.activeElement)).toBe(true);
      },
    };

    it.each(['button', 'menu', 'dialog'] as const)(
      'goes to the list when the row goes while the %s has it',
      async (holder) => {
        state('c1');
        render(
          <StrictMode>
            <List />
          </StrictMode>,
        );
        await settle();
        holders[holder]();
        removeBea();
        await settle();
        await waitFor(() => expect(document.activeElement).toBe(list()));
        expect(document.body.style.pointerEvents).not.toBe('none');
      },
    );

    it.each(['button', 'menu', 'dialog'] as const)(
      'goes to the list when the button goes while the %s has it',
      async (holder) => {
        state('c1');
        render(<List />);
        await settle();
        holders[holder]();
        bringBeaBack();
        await settle();
        expect(trigger()).toBeNull();
        await waitFor(() => expect(document.activeElement).toBe(list()));
      },
    );

    it('stays where it was when it was somewhere else', async () => {
      state('c1');
      render(<List />);
      const elsewhere = screen.getByRole('textbox', { name: 'elsewhere' });
      elsewhere.focus();
      removeBea();
      await settle();
      expect(document.activeElement).toBe(elsewhere);
    });
  });
});
