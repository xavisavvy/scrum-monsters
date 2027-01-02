import { act, fireEvent, render, screen } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAbilities } from '@/lib/stores/useAbilities';
import { useGameState, BOSS_EFFECT_KEY } from '@/lib/stores/useGameState';
import { useItemStore } from '@/lib/stores/useItemStore';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import type { ItemType } from '@shared/itemTypes';
import { BattleScreen } from '../BattleScreen';
import { ItemBar } from './ItemBar';

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
// Everything BattleScreen draws around the bar, for the spectator and live region tests.
vi.mock('@/hooks/use-is-mobile', () => ({ useIsMobile: () => false }));
vi.mock('../BossDisplay', () => ({ BossDisplay: () => null }));
vi.mock('../ScoreSubmission', () => ({ ScoreSubmission: () => null }));
vi.mock('../Discussion', () => ({ Discussion: () => null }));
vi.mock('../PlayerHUD', () => ({ PlayerHUD: () => null }));
vi.mock('../EmoteModal', () => ({ EmoteModal: () => null }));
vi.mock('../PlayerController', () => ({ PlayerController: () => null }));
vi.mock('../TeamPerformanceTracker', () => ({ TeamPerformanceTracker: () => null }));
vi.mock('../TeamCelebration', () => ({ TeamCelebration: () => null }));
vi.mock('../TeamCompetitionModal', () => ({ TeamCompetitionModal: () => null }));
vi.mock('../TimerDisplay', () => ({ TimerDisplay: () => null }));
vi.mock('../FloatingXPManager', () => ({ FloatingXPManager: () => null }));
vi.mock('../AbilityBar', () => ({ AbilityBar: () => null }));
vi.mock('../BossStatusStrip', () => ({ BossStatusStrip: () => null }));
vi.mock('../CountdownOverlay', () => ({ CountdownOverlay: () => null }));
vi.mock('../ComboNotification', () => ({ ComboNotification: () => null }));
vi.mock('../phone/PhoneBattle', () => ({ PhoneBattle: () => null }));
vi.mock('@/components/ui/MusicControls', () => ({ MusicControls: () => null }));
vi.mock('@/lib/stores/useAudio', () => {
  const audio = { fadeInBossMusic: () => {}, stopBossMusic: () => {} };
  return { useAudio: Object.assign((select: (s: typeof audio) => unknown) => select(audio), { getState: () => audio }) };
});

const emit = vi.fn();

function seed({ team = 'developers', hp = 50 } = {}) {
  const me = { id: 'p1', name: 'Me', team, avatar: 'wizard' };
  useGameState.setState({
    activeEffects: {},
    currentPlayer: me as any,
    currentLobby: {
      id: 'L1',
      gamePhase: 'battle',
      players: [me],
      boss: { id: 'b', name: 'Boss', sprite: 'bug-hydra.png', currentHealth: 100, maxHealth: 100, defeated: false },
      playerCombatStates: { p1: { hp, maxHp: 100, isDowned: false } },
    } as any,
  });
}

const hold = (counts: Partial<Record<ItemType, number>>) =>
  act(() => useItemStore.setState({ inventory: new Map(Object.entries(counts) as [ItemType, number][]) }));

/** Past the 300 ms in which a changed bar ignores clicks. */
const settle = () => act(() => void vi.advanceTimersByTime(300));
const cells = () => screen.queryAllByRole('button');
const cell = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name},`) });
/** A pointer click; fireEvent's default detail of 0 is a key press. */
const click = (element: Element) => fireEvent.click(element, { detail: 1 });

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(toast.error).mockClear();
  emit.mockClear();
  useWebSocket.setState({ socket: { emit, on: () => {}, off: () => {} } as any });
  useAbilities.setState({ cooldowns: new Map() });
  useItemStore.getState().resetInventory();
  seed();
});

afterEach(() => {
  act(() => {
    useItemStore.getState().resetInventory();
    vi.runOnlyPendingTimers();
  });
  vi.useRealTimers();
});

describe('ItemBar', () => {
  it('renders nothing with no items, the hint target included', () => {
    const { container } = render(<ItemBar />);
    expect(container.innerHTML).toBe('');
    hold({ bomb: 0 });
    expect(container.innerHTML).toBe('');
  });

  it('shows held items in the fixed order and closes up when one runs out', () => {
    const { container } = render(<ItemBar />);
    hold({ cleanse: 1, bomb: 2, heal_potion: 3 });
    const shown = () => cells().map(c => c.getAttribute('aria-label')?.split(',')[0]);
    expect(shown()).toEqual(['Heal Potion', 'Bomb', 'Cleanse']);
    expect(cell('Bomb').textContent).toContain('x2');
    expect(container.querySelector('[data-hint-target="item-bar"]')).toBeTruthy();
    hold({ cleanse: 1, heal_potion: 3 });
    expect(shown()).toEqual(['Heal Potion', 'Cleanse']);
  });

  it('colours the border and count inline and lays out 3 columns, 4 in a window 600px high or less', () => {
    const { container } = render(<ItemBar />);
    hold({ bomb: 1 });
    expect(cell('Bomb').style.borderColor).toMatch(/#FB923C|rgb\(251, 146, 60\)/i);
    expect(screen.getByText('x1').style.color).toMatch(/#FB923C|rgb\(251, 146, 60\)/i);
    const grid = container.querySelector('[data-hint-target="item-bar"]')!.className;
    expect(grid).toContain('grid-cols-[repeat(3,56px)]');
    expect(grid).toContain('[@media(max-height:600px)]:grid-cols-[repeat(4,44px)]');
  });

  it('names each cell, adding why an unavailable one is', () => {
    render(<ItemBar />);
    hold({ damage_boost: 1, bomb: 2 });
    act(() =>
      useGameState.setState({
        activeEffects: {
          [BOSS_EFFECT_KEY]: [{ effectType: 'phased_out', expiresAt: Date.now() + 5000 } as any],
        },
      }),
    );
    for (const [name, label] of [
      ['Damage Boost', 'Damage Boost, 1 held. +50% damage for 10s'],
      ['Bomb', 'Bomb, 2 held. Hits the boss for 100. The boss is phased out.'],
    ]) {
      expect(cell(name).getAttribute('aria-label')).toBe(label);
      expect(cell(name).getAttribute('title')).toBe(label);
    }
  });

  it('keeps an unavailable cell clickable: one toast, nothing sent', () => {
    seed({ hp: 100 });
    render(<ItemBar />);
    hold({ heal_potion: 1 });
    settle();
    const potion = cell('Heal Potion');
    expect(potion.getAttribute('aria-disabled')).toBe('true');
    expect(potion.hasAttribute('disabled')).toBe(false);
    click(potion);
    expect(vi.mocked(toast.error).mock.calls).toEqual([
      ['Your HP is full. Heal Potion not used.', { id: 'item', duration: 2500 }],
    ]);
    expect(emit).not.toHaveBeenCalled();
  });

  it('ignores a click within 300 ms of an inventory change, while Enter works at once', () => {
    render(<ItemBar />);
    hold({ bomb: 2, shield: 1 });
    settle();
    hold({ bomb: 2 });
    act(() => void vi.advanceTimersByTime(299));
    click(cell('Bomb'));
    expect(emit).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1));
    click(cell('Bomb'));
    expect(emit.mock.calls).toEqual([['use_item', { itemType: 'bomb' }]]);

    emit.mockClear();
    act(() => useItemStore.getState().clearPending());
    hold({ bomb: 1 });
    // A native button turns Enter into a click with detail 0.
    fireEvent.click(cell('Bomb'), { detail: 0 });
    expect(emit.mock.calls).toEqual([['use_item', { itemType: 'bomb' }]]);
  });

  it('moves keyboard focus to a neighbour when the last of an item is used', () => {
    render(<ItemBar />);
    hold({ damage_boost: 1, shield: 1, bomb: 1 });
    cell('Shield Charm').focus();
    fireEvent.click(cell('Shield Charm'), { detail: 0 });
    hold({ damage_boost: 1, bomb: 1 });
    expect(document.activeElement).toBe(cell('Bomb'));

    // Holding Enter goes no further than the item it was pressed on.
    expect(fireEvent.keyDown(cell('Bomb'), { key: 'Enter', repeat: true })).toBe(false);
    expect(fireEvent.keyDown(cell('Bomb'), { key: 'Enter' })).toBe(true);
  });

  it('leaves focus alone when the last of an item was used with the mouse', () => {
    render(<ItemBar />);
    hold({ shield: 1, bomb: 1 });
    settle();
    cell('Shield Charm').focus();
    click(cell('Shield Charm'));
    hold({ bomb: 1 });
    expect(document.activeElement).not.toBe(cell('Bomb'));
  });

  it('sends nothing while an item is pending', () => {
    render(<ItemBar />);
    hold({ bomb: 2, shield: 1 });
    settle();
    click(cell('Bomb'));
    click(cell('Bomb'));
    click(cell('Shield Charm'));
    fireEvent.click(cell('Shield Charm'), { detail: 0 });
    expect(emit).toHaveBeenCalledTimes(1);
    expect(cell('Bomb').className).toContain('animate-pulse');
  });

  it('pulses a cell for 200 ms when its count rises', () => {
    render(<ItemBar />);
    hold({ bomb: 1 });
    hold({ bomb: 2 });
    expect(cell('Bomb').className).toContain('scale-110');
    act(() => void vi.advanceTimersByTime(200));
    expect(cell('Bomb').className).not.toContain('scale-110');
  });
});

describe('ItemBar on the battle screen', () => {
  it('is not shown to spectators', () => {
    hold({ bomb: 1 });
    const shown = render(<BattleScreen />);
    expect(cells().some(c => c.getAttribute('aria-label')?.startsWith('Bomb'))).toBe(true);
    shown.unmount();

    seed({ team: 'spectators' });
    render(<BattleScreen />);
    expect(screen.queryByRole('button', { name: /^Bomb,/ })).toBeNull();
  });
});
