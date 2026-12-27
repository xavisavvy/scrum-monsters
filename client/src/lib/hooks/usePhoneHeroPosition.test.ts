import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { usePhoneHeroPosition } from './usePhoneHeroPosition';

const emit = vi.fn();
const handlers = new Set<(response: { result: string }) => void>();
const socket = {
  on: (_event: string, handler: (response: { result: string }) => void) => handlers.add(handler),
  off: (_event: string, handler: (response: { result: string }) => void) => handlers.delete(handler),
};
const reconnect = (result = 'success') => act(() => { handlers.forEach(h => h({ result })); });

function seed(ids: string[], gamePhase = 'battle') {
  const players = ids.map(id => ({ id, name: id }));
  act(() => {
    useGameState.setState({
      currentPlayer: { id: 'me', name: 'me' } as any,
      currentLobby: { id: 'L1', gamePhase, players, playerCombatStates: {} } as any,
    });
  });
}

const sent = () => emit.mock.calls;

beforeEach(() => {
  emit.mockClear();
  handlers.clear();
  useWebSocket.setState({ emit, socket: socket as any });
  seed(['a', 'b', 'me']);
});

describe('usePhoneHeroPosition', () => {
  it('sends your fixed spot once on entering the battle', () => {
    renderHook(() => usePhoneHeroPosition());
    expect(sent()).toEqual([['player_pos', { x: 40, y: 18 }]]);
  });

  it('sends nothing on a hit, a rename or a player joining behind you', () => {
    renderHook(() => usePhoneHeroPosition());
    emit.mockClear();
    seed(['a', 'b', 'me', 'c']);
    act(() => {
      useGameState.setState(s => ({
        currentLobby: { ...s.currentLobby!, playerCombatStates: { me: { hp: 1, maxHp: 100 } as any } },
      }));
    });
    expect(sent()).toEqual([]);
  });

  it('sends again when your place in the lobby changes', () => {
    renderHook(() => usePhoneHeroPosition());
    emit.mockClear();
    seed(['b', 'me']);
    expect(sent()).toEqual([['player_pos', { x: 36, y: 18 }]]);
  });

  it('sends again after a reconnect, not after a refused one', () => {
    const { unmount } = renderHook(() => usePhoneHeroPosition());
    emit.mockClear();
    reconnect('grace_expired');
    expect(sent()).toEqual([]);
    reconnect();
    expect(sent()).toEqual([['player_pos', { x: 40, y: 18 }]]);
    unmount();
    expect(handlers.size).toBe(0);
  });

  it('sends nothing outside the battle, and once when it begins', () => {
    seed(['a', 'b', 'me'], 'reveal');
    renderHook(() => usePhoneHeroPosition());
    reconnect();
    expect(sent()).toEqual([]);
    seed(['a', 'b', 'me']);
    expect(sent()).toHaveLength(1);
  });
});
