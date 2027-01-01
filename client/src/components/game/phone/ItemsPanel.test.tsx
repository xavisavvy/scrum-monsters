import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ITEM_REFUSALS } from '@shared/itemCopy';
import { BOSS_EFFECT_KEY, useGameState } from '@/lib/stores/useGameState';
import { useItemStore } from '@/lib/stores/useItemStore';
import { ignoreTapsBriefly } from '@/lib/utils/ignoreTaps';
import { ItemsPanel } from './ItemsPanel';

const socketEmit = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());
vi.mock('@/lib/stores/useWebSocket', () => {
  const state = { socket: { emit: socketEmit } };
  const useWebSocket = (selector?: (s: typeof state) => unknown) => (selector ? selector(state) : state);
  useWebSocket.getState = () => state;
  return { useWebSocket };
});
vi.mock('sonner', () => ({ toast: { error: toastError, success: vi.fn() } }));
vi.mock('@/lib/utils/ignoreTaps', () => ({ DOUBLE_TAP_GUARD_MS: 500, ignoreTapsBriefly: vi.fn() }));

function seed({ phase = 'battle', downed = false, hp = 50, phasedOut = false } = {}) {
  useGameState.setState({
    currentPlayer: { id: 'p1', name: 'Me', avatar: 'warrior', team: 'developers' },
    currentLobby: {
      id: 'L1',
      gamePhase: phase,
      players: [],
      playerCombatStates: { p1: { hp, maxHp: 100, isDowned: downed } },
    },
    activeEffects: phasedOut
      ? { [BOSS_EFFECT_KEY]: [{ effectType: 'phased_out', expiresAt: Date.now() + 5000 }] }
      : {},
  } as any);
}

const hold = (...items: Array<[string, number]>) =>
  act(() => { useItemStore.setState({ inventory: new Map(items as any) }); });

const onOpenChange = vi.fn();
/** The panel behind a button, as ActionButtons has it. */
function Harness({ startOpen = true }: { startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <>
      <button type="button" onClick={e => { e.currentTarget.focus(); setOpen(true); }}>Items button</button>
      <ItemsPanel
        open={open}
        onOpenChange={next => {
          onOpenChange(next);
          setOpen(next);
        }}
      />
    </>
  );
}

const dialog = () => screen.queryByRole('dialog', { name: 'Items' });
const rows = () => Array.from(dialog()!.querySelectorAll<HTMLButtonElement>('.items-row'));
const row = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name} x`) });
const tap = (el: HTMLElement) => fireEvent.click(el, { detail: 1 });
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const off = (el: HTMLElement) => el.getAttribute('aria-disabled') === 'true';

beforeEach(() => {
  vi.useFakeTimers();
  socketEmit.mockClear();
  toastError.mockClear();
  onOpenChange.mockClear();
  vi.mocked(ignoreTapsBriefly).mockClear();
  useItemStore.getState().resetInventory();
  seed();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('ItemsPanel', () => {
  it('lists only the held items, in order, with count and effect', () => {
    hold(['damage_boost', 1], ['bomb', 2], ['heal_potion', 3]);
    render(<Harness />);
    expect(rows().map(r => r.textContent)).toEqual([
      '💚Heal Potion x3Restores 30 HP',
      '⚔️Damage Boost x1+50% damage for 10s',
      '💣Bomb x2Hits the boss for 100',
    ]);
    expect(rows()[0].style.borderLeftColor).toBeTruthy();
  });

  it('uses a ready item once, closes and swallows the next tap', () => {
    hold(['shield', 2]);
    render(<Harness />);
    advance(500);
    const shield = row('Shield Charm');
    tap(shield);
    tap(shield);
    expect(socketEmit.mock.calls).toEqual([['use_item', { itemType: 'shield' }]]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(ignoreTapsBriefly).toHaveBeenCalledTimes(1);
    expect(dialog()).toBeNull();
  });

  it('ignores a tap 499 ms after opening', () => {
    hold(['shield', 2]);
    render(<Harness />);
    advance(499);
    tap(row('Shield Charm'));
    expect(socketEmit).not.toHaveBeenCalled();
    expect(dialog()).not.toBeNull();
    advance(1);
    tap(row('Shield Charm'));
    expect(socketEmit).toHaveBeenCalledTimes(1);
  });

  it('ignores a tap 499 ms after the list changed', () => {
    hold(['shield', 1]);
    render(<Harness />);
    advance(2000);
    hold(['heal_potion', 1], ['shield', 1]);
    expect(rows()).toHaveLength(2);
    advance(499);
    tap(row('Shield Charm'));
    expect(socketEmit).not.toHaveBeenCalled();
    advance(1);
    tap(row('Shield Charm'));
    expect(socketEmit).toHaveBeenCalledTimes(1);
  });

  it('takes Enter on a focused row at once', () => {
    hold(['shield', 1]);
    render(<Harness />);
    // A keyboard press is a click with detail 0.
    fireEvent.click(row('Shield Charm'), { detail: 0 });
    expect(socketEmit).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['heal_potion', 'Heal Potion', { hp: 100 }, ITEM_REFUSALS.hpFull, 'Your HP is full.'],
    ['bomb', 'Bomb', { phasedOut: true }, ITEM_REFUSALS.bossPhasedOut, 'The boss is phased out.'],
  ])('refuses %s with its reason, keeps the panel and sends nothing', (type, name, state, sentence, reason) => {
    seed(state);
    hold([type, 1]);
    render(<Harness />);
    advance(500);
    const refused = row(name);
    expect(off(refused)).toBe(true);
    expect(refused.textContent).toContain(`${name} x1${reason}`);
    expect(refused.textContent).not.toContain('not used');
    expect(refused.querySelector('.items-icon')!.className).toContain('opacity-50');
    tap(refused);
    expect(toastError).toHaveBeenCalledWith(sentence, { id: 'item', duration: 2500 });
    expect(socketEmit).not.toHaveBeenCalled();
    expect(dialog()).not.toBeNull();
  });

  it('sends nothing while a use is waiting for its answer', () => {
    hold(['shield', 1], ['damage_boost', 1]);
    useItemStore.setState({ pendingItem: 'shield' });
    render(<Harness />);
    advance(500);
    for (const r of rows()) {
      expect(off(r)).toBe(true);
      tap(r);
    }
    expect(socketEmit).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
    expect(dialog()).not.toBeNull();
  });

  it('shows the banner and makes every row unavailable when you are down', () => {
    seed({ downed: true });
    hold(['shield', 1], ['bomb', 1]);
    render(<Harness />);
    advance(500);
    expect(dialog()!.querySelector('.items-banner')!.textContent).toBe(ITEM_REFUSALS.downed);
    expect(rows().every(off)).toBe(true);
    tap(row('Bomb'));
    expect(socketEmit).not.toHaveBeenCalled();
  });

  it('says how to get an item when you have none', () => {
    render(<Harness />);
    expect(dialog()!.textContent).toContain('No items yet');
    expect(dialog()!.textContent).toContain('You get one when a ticket closes.');
  });

  it('closes when the phase leaves battle', () => {
    hold(['shield', 1]);
    render(<Harness />);
    expect(onOpenChange).not.toHaveBeenCalled();
    act(() => seed({ phase: 'reveal' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(dialog()).toBeNull();
  });

  it('focuses the dialog, and Escape returns focus to the button', () => {
    hold(['shield', 1]);
    render(<Harness startOpen={false} />);
    const opener = screen.getByRole('button', { name: 'Items button' });
    fireEvent.click(opener);
    advance(0);
    expect(document.activeElement).toBe(dialog());
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    advance(0);
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});
