import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Lobby, Player } from '@shared/gameEvents';
import { shouldResetInventory, useItemStore, useItemSync } from './useItemStore';
import { useGameState } from './useGameState';
import { useWebSocket } from './useWebSocket';

const { toastMock } = vi.hoisted(() => ({
  toastMock: Object.assign(vi.fn(), { success: vi.fn(), info: vi.fn(), error: vi.fn() }),
}));
vi.mock('sonner', () => ({ toast: toastMock }));

const FAILED = "Couldn't use the item. Try again.";
const ITEM_TOAST = { id: 'item', duration: 2500 };

type Handler = (data?: unknown) => void;
const handlers = new Map<string, Handler>();
const emit = vi.fn();
const socket = {
  on: (event: string, handler: Handler) => handlers.set(event, handler),
  off: (event: string) => handlers.delete(event),
  emit,
};
const fire = (event: string, data?: unknown) => act(() => handlers.get(event)!(data));

const awarded = (playerId: string, itemType: string, newCount: number, fromPlayerId?: string) =>
  fire('item:awarded', { playerId, itemType, newCount, fromPlayerId, seq: 1, timestamp: 0 });
const applied = (playerId: string, itemType: string, extra: Record<string, unknown> = {}) =>
  fire('item:effect_applied', { playerId, itemType, effectType: 'x', value: 0, targetIds: [playerId], seq: 1, timestamp: 0, ...extra });

const store = () => useItemStore.getState();
const said = () => toastMock.success.mock.calls.map((c) => c[0]);

describe('useItemStore', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    handlers.clear();
    emit.mockClear();
    toastMock.success.mockClear();
    toastMock.error.mockClear();
    store().resetInventory();
    useWebSocket.setState({ socket: socket as never });
    useGameState.setState({
      currentPlayer: { id: 'me' } as Player,
      currentLobby: {
        id: 'A',
        players: [{ id: 'me', name: 'Ana' }, { id: 'b', name: 'Bo' }, { id: 'c', name: 'Cy' }],
      } as unknown as Lobby,
    });
    renderHook(() => useItemSync());
  });

  afterEach(() => {
    store().resetInventory();
    vi.useRealTimers();
  });

  const hold = () => useItemStore.setState({ inventory: new Map([['bomb', 2]]) });
  const use = () => act(() => store().useItem('bomb'));

  describe('a use that gets no item back', () => {
    it('is ready again after a refusal, without a toast of its own', () => {
      hold();
      use();
      fire('game_error', { message: 'The boss is phased out. Bomb not used.', code: 'item_refused' });
      expect(store().pendingItem).toBeNull();
      use();
      expect(emit).toHaveBeenCalledTimes(2);
      expect(store().inventory.get('bomb')).toBe(2);
      expect(toastMock.error).not.toHaveBeenCalled();
    });

    it.each([
      ['the socket drops', () => fire('disconnect')],
      ['no answer comes in 5 s', () => act(() => { vi.advanceTimersByTime(5000); })],
    ])('says so once when %s', (_name, happen) => {
      hold();
      use();
      happen();
      act(() => { vi.advanceTimersByTime(10_000); });
      expect(store().pendingItem).toBeNull();
      expect(toastMock.error.mock.calls).toEqual([[FAILED, ITEM_TOAST]]);
    });

    it('stays quiet when the answer arrives in time', () => {
      hold();
      use();
      fire('item:used', { playerId: 'me', itemType: 'bomb', remainingCount: 1, seq: 1, timestamp: 0 });
      act(() => { vi.advanceTimersByTime(10_000); });
      fire('disconnect');
      expect(toastMock.error).not.toHaveBeenCalled();
    });

    it("keeps waiting through a teammate's answer", () => {
      hold();
      use();
      applied('b', 'bomb');
      expect(store().pendingItem).toBe('bomb');
    });
  });

  describe('when an item works', () => {
    it.each([
      ['damage_boost', {}, 'Damage Boost on'],
      ['shield', {}, 'Shield Charm on'],
      ['bomb', { value: 125 }, 'Bomb hit for 125'],
      ['revive_token', { targetIds: ['b'] }, 'You revived Bo'],
      ['revive_token', { targetIds: ['gone'] }, 'You revived A teammate'],
      ['cold_brew', {}, 'Cooldowns finished'],
      ['cleanse', { removed: ['silenced'] }, 'Silence removed'],
      ['cleanse', { removed: ['drained'] }, 'Drained removed'],
      ['cleanse', { removed: ['drained', 'silenced'] }, 'Silence and Drained removed'],
    ])('tells the user: %s %o', (itemType, extra, sentence) => {
      applied('me', itemType, extra);
      expect(toastMock.success.mock.calls).toEqual([[sentence, ITEM_TOAST]]);
    });

    it('says nothing for a Heal Potion', () => {
      applied('me', 'heal_potion');
      expect(toastMock.success).not.toHaveBeenCalled();
    });

    it('tells the revived player who did it', () => {
      applied('b', 'revive_token', { targetIds: ['me'] });
      expect(said()).toEqual(['Bo revived you']);
    });

    it.each(['damage_boost', 'shield', 'bomb', 'revive_token', 'cold_brew', 'cleanse'])(
      "says nothing about a teammate's %s",
      (itemType) => {
        applied('b', itemType, { targetIds: ['c'], removed: ['silenced'] });
        expect(toastMock.success).not.toHaveBeenCalled();
      },
    );
  });

  describe('Supply Drop', () => {
    const settle = () => act(() => { vi.advanceTimersByTime(150); });

    it.each([
      [
        [['me', 'bomb'], ['b', 'shield'], ['c', 'cleanse']],
        'Supply Drop: you got a Bomb, and Bo and Cy got one each',
      ],
      [[['me', 'bomb'], ['me', 'shield'], ['b', 'cleanse']], 'Supply Drop: you got 2 items, and Bo got one'],
      [[['me', 'bomb'], ['me', 'shield'], ['me', 'cleanse']], 'Supply Drop: you got 3 items'],
      [[['b', 'shield'], ['c', 'cleanse']], 'Supply Drop: Bo and Cy got one each'],
      [[['b', 'shield']], 'Supply Drop: Bo got one'],
    ])('gives the caster one toast for %j', (awards, sentence) => {
      awards.forEach(([to, item]) => awarded(to, item, 1, 'me'));
      expect(toastMock.success).not.toHaveBeenCalled();
      settle();
      expect(said()).toEqual([sentence]);
    });

    it('gives an ally one toast and no second announcement', () => {
      awarded('b', 'bomb', 1, 'b');
      awarded('me', 'shield', 1, 'b');
      awarded('c', 'cleanse', 1, 'b');
      settle();
      expect(said()).toEqual(['Bo gave you a Shield Charm']);
      expect(store().announcement).toBe('');
      expect(store().inventory.get('shield')).toBe(1);
    });

    it('tells a bystander nothing', () => {
      awarded('b', 'bomb', 1, 'b');
      awarded('c', 'cleanse', 1, 'b');
      settle();
      expect(toastMock.success).not.toHaveBeenCalled();
    });

    it('has no toast for an award without a giver', () => {
      awarded('me', 'bomb', 1);
      settle();
      expect(toastMock.success).not.toHaveBeenCalled();
    });
  });

  describe('announcement', () => {
    it('names a gained item, then empties', () => {
      awarded('me', 'bomb', 1);
      expect(store().announcement).toBe('You got a Bomb');
      act(() => { vi.advanceTimersByTime(3000); });
      expect(store().announcement).toBe('');
    });

    it("ignores a teammate's award", () => {
      awarded('b', 'bomb', 1);
      expect(store().announcement).toBe('');
      expect(store().inventory.size).toBe(0);
    });
  });

  it('replaces every count with the inventory, dropping what is not an item or a count', () => {
    useItemStore.setState({ inventory: new Map([['bomb', 2]]) });
    store().handleInventory({ shield: 3, cleanse: 5, heal_potion: 0, damage_boost: 6, nonsense: 1, toString: 2 } as never);
    expect([...store().inventory]).toEqual([['shield', 3], ['cleanse', 5]]);
  });

  it.each([
    [undefined, 'A', false],
    ['A', 'A', false],
    ['A', 'B', true],
    ['A', undefined, true],
    [undefined, undefined, false],
  ])('resets from lobby %s to %s: %s', (previous, next, reset) => {
    expect(shouldResetInventory(previous, next)).toBe(reset);
  });

  it('clears the old lobby once the next one is known, even with no lobby in between', () => {
    store().enterLobby('A');
    store().enterLobby(undefined);
    useItemStore.setState({ inventory: new Map([['bomb', 2]]) });
    store().enterLobby('B');
    expect(store().inventory.size).toBe(0);
  });

  it('keeps counts that arrive for the next lobby before the page moves to it', () => {
    store().enterLobby('A');
    store().handleInventory({ bomb: 1 }, 'B');
    store().enterLobby('B');
    expect([...store().inventory]).toEqual([['bomb', 1]]);
  });
});
