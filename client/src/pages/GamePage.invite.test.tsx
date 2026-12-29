import { act, render, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { PlayerNameStorage } from '@/lib/utils/playerNameStorage';
import GamePage from './GamePage';

const ws = vi.hoisted(() => {
  const handlers = new Map<string, Set<(data: unknown) => void>>();
  const socket = {
    on: (event: string, fn: (data: unknown) => void) => {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event)!.add(fn);
    },
    off: (event: string, fn: (data: unknown) => void) => handlers.get(event)?.delete(fn),
  };
  const api = {
    socket,
    emit: vi.fn(),
    reconnectToLobby: vi.fn(() => false),
    getReconnectToken: () => null,
    clearReconnectionState: vi.fn(),
    lastLobbySnapshot: null,
  };
  return { api, receive: (event: string, data: unknown) => handlers.get(event)?.forEach((fn) => fn(data)) };
});

vi.mock('@/lib/stores/useWebSocket', () => {
  const useWebSocket: any = (selector?: (s: typeof ws.api) => unknown) => (selector ? selector(ws.api) : ws.api);
  useWebSocket.getState = () => ws.api;
  return { useWebSocket };
});
vi.mock('@/lib/stores/useAudio', () => ({
  useAudio: (selector?: (s: any) => unknown) => { const api = { fadeOutMenuMusic: vi.fn() }; return selector ? selector(api) : api; },
}));
vi.mock('@/components/tutorial/TutorialOverlay', () => ({ TutorialOverlay: () => null }));
vi.mock('@/components/ui/YoutubeAudioPlayer', () => ({ YoutubeAudioPlayer: () => null }));
vi.mock('@/components/seo/PageMeta', () => ({ PageMeta: () => null }));
vi.mock('@/components/game/BattleScreen', () => ({ BattleScreen: () => null }));
vi.mock('@/components/game/Lobby', () => ({ Lobby: () => null }));
vi.mock('@/components/game/AvatarSelection', () => ({ AvatarSelection: () => null }));

/** Opens a game's address from another page, so there is something to go back to. */
function openInvite(link = '/game/abc123') {
  const router = createMemoryRouter(
    [
      { path: '/before', element: null },
      { path: '/play', element: null },
      { path: '/room/:roomId', element: null },
      { path: '/game/:lobbyId', element: <GamePage /> },
    ],
    { initialEntries: ['/before', link], initialIndex: 1 },
  );
  render(<RouterProvider router={router} />);
  const at = () => router.state.location.pathname + router.state.location.search;
  const back = async () => {
    await act(() => router.navigate(-1));
    return at();
  };
  return { at, back };
}

describe('GamePage opened from a link', () => {
  beforeEach(() => {
    localStorage.clear();
    ws.api.emit.mockClear();
    useGameState.setState({ currentLobby: null, currentPlayer: null, isLeavingLobby: false } as any);
  });

  it('sends a visitor without a name to the join form, joins nothing, and lets Back leave', async () => {
    const page = openInvite();

    await waitFor(() => expect(page.at()).toBe('/play?join=ABC123'));
    expect(ws.api.emit).not.toHaveBeenCalled();
    expect(await page.back()).toBe('/before');
  });

  it("sends a visitor without a name to a recurring room's own page", async () => {
    const page = openInvite('/game/DAILY-STANDUP');

    await waitFor(() => expect(page.at()).toBe('/room/daily-standup'));
    expect(ws.api.emit).not.toHaveBeenCalled();
    expect(await page.back()).toBe('/before');
  });

  it('joins at once with a saved name', async () => {
    PlayerNameStorage.saveName('Ann');
    openInvite();

    await waitFor(() => expect(ws.api.emit).toHaveBeenCalledWith('join_lobby', { lobbyId: 'ABC123', playerName: 'Ann' }));
  });

  it.each([
    ['the lobby is gone', 'game_error', { message: 'Lobby not found' }],
    ['the saved session is no longer valid', 'reconnect_response', { result: 'invalid_token' }],
  ])('lets Back leave when %s', async (_why, event, data) => {
    PlayerNameStorage.saveName('Ann');
    const page = openInvite();
    await waitFor(() => expect(ws.api.emit).toHaveBeenCalled());

    act(() => ws.receive(event, data));

    await waitFor(() => expect(page.at()).toBe('/play'));
    expect(await page.back()).toBe('/before');
  });
});
