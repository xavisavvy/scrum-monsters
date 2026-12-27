import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useState } from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { PhoneLobby, type LobbyTabId } from './PhoneLobby';
import { LobbyMenu } from './LobbyMenu';

vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector?: (s: unknown) => unknown) => {
    const state = { emit: vi.fn() };
    return selector ? selector(state) : state;
  },
}));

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

  it('Lobby settings closes the menu, then opens the settings', async () => {
    seed('host');
    render(<LobbyMenu onLobbySettings={onLobbySettings} />);
    menuRows();
    fireEvent.click(screen.getByRole('button', { name: 'Lobby settings' }));
    await waitFor(() => expect(onLobbySettings).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
