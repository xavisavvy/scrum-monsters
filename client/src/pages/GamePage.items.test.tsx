import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { useItemStore } from '@/lib/stores/useItemStore';
import { PlayerNameStorage } from '@/lib/utils/playerNameStorage';
import GamePage from './GamePage';

// Phase 60 D-14: a refused item is said once, and GamePage is who says it.
vi.mock('sonner', () => ({ toast: toastMock }));

const { mockSocket, listeners, toastMock } = vi.hoisted(() => {
  const listeners = new Map<string, Set<(data: any) => void>>();
  return {
    listeners,
    mockSocket: {
      on: (e: string, h: (d: any) => void) => {
        if (!listeners.has(e)) listeners.set(e, new Set());
        listeners.get(e)!.add(h);
      },
      off: (e: string, h?: (d: any) => void) => {
        if (h) listeners.get(e)?.delete(h);
        else listeners.delete(e);
      },
      emit: vi.fn(),
      connected: true,
    },
    toastMock: Object.assign(vi.fn(), { success: vi.fn(), info: vi.fn(), error: vi.fn() }),
  };
});

vi.mock('@/lib/stores/useWebSocket', () => {
  const api = {
    socket: mockSocket,
    emit: vi.fn(),
    reconnectToLobby: () => true,
    getReconnectToken: () => null,
    clearReconnectionState: vi.fn(),
  };
  const useWebSocket: any = (selector?: (s: typeof api) => unknown) => (selector ? selector(api) : api);
  useWebSocket.getState = () => ({ ...api, lastLobbySnapshot: null });
  useWebSocket.setState = vi.fn();
  return { useWebSocket };
});
vi.mock('@/lib/stores/useAudio', () => ({
  useAudio: (selector?: (s: any) => unknown) => { const api = { fadeOutMenuMusic: vi.fn() }; return selector ? selector(api) : api; },
}));
vi.mock('@/components/tutorial/TutorialOverlay', () => ({ TutorialOverlay: () => null }));
vi.mock('@/components/ui/YoutubeAudioPlayer', () => ({ YoutubeAudioPlayer: () => null }));
vi.mock('@/components/seo/PageMeta', () => ({ PageMeta: () => null }));
vi.mock('@/components/game/Lobby', () => ({ Lobby: () => <div data-testid="lobby" /> }));

const SENTENCE = 'The boss is phased out. Bomb not used.';

describe('GamePage item refusals', () => {
  beforeEach(() => {
    listeners.clear();
    mockSocket.emit.mockClear();
    toastMock.error.mockClear();
    toastMock.mockClear();
    PlayerNameStorage.saveName('Alice');
    useGameState.setState({
      currentLobby: { id: 'ABC123', gamePhase: 'lobby', tickets: [], completedTickets: [], players: [
        { id: 'p1', name: 'Alice', isHost: true },
      ] } as any,
      currentPlayer: { id: 'p1', hasSelectedAvatar: true, isHost: true } as any,
    });
  });
  afterEach(() => {
    localStorage.clear();
    useItemStore.getState().resetInventory();
    useGameState.getState().clearAll();
  });

  it('shows one toast with the id item, and the next item still works', async () => {
    const router = createMemoryRouter([{ path: '/game/:lobbyId', element: <GamePage /> }], { initialEntries: ['/game/ABC123'] });
    render(<RouterProvider router={router} />);
    await vi.waitFor(() => expect(listeners.get('game_error')?.size).toBe(2));
    useItemStore.setState({ inventory: new Map([['bomb', 1]]) });

    useItemStore.getState().useItem('bomb');
    listeners.get('game_error')!.forEach((h) => h({ message: SENTENCE, code: 'item_refused' }));

    expect(toastMock.error.mock.calls).toEqual([[SENTENCE, { id: 'item', duration: 2500 }]]);
    expect(toastMock).not.toHaveBeenCalled();
    useItemStore.getState().useItem('bomb');
    expect(mockSocket.emit.mock.calls.filter(([e]) => e === 'use_item')).toHaveLength(2);
  });
});
