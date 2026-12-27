import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { PlayerActionsMenu } from './PlayerActionsMenu';

const mockEmit = vi.fn();
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: () => ({ emit: mockEmit }),
}));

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
