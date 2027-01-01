import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLASS_ABILITY_CONFIGS } from '@shared/abilityTypes';
import { useAbilities } from '@/lib/stores/useAbilities';
import { useQuality } from '@/lib/settings/qualitySettings';
import { useClassMastery } from '@/lib/stores/useClassMastery';
import { useGameState } from '@/lib/stores/useGameState';
import { useItemStore } from '@/lib/stores/useItemStore';
import { ActionButtons } from './ActionButtons';
import { YourButtons } from './YourButtons';

const emit = vi.hoisted(() => vi.fn());
const socketEmit = vi.hoisted(() => vi.fn());
vi.mock('@/lib/stores/useWebSocket', () => {
  const state = { emit, socket: { emit: socketEmit } };
  const useWebSocket = (selector?: (s: typeof state) => unknown) => (selector ? selector(state) : state);
  useWebSocket.getState = () => state;
  return { useWebSocket };
});

function seed(avatar = 'warrior', { team = 'developers', phase = 'battle', downed = false } = {}) {
  useGameState.setState({
    currentPlayer: { id: 'p1', name: 'Me', avatar, team },
    currentLobby: {
      id: 'L1',
      gamePhase: phase,
      players: [],
      playerCombatStates: { p2: { isDowned: downed } },
    },
    activeEffects: {},
  } as any);
}

function silence(ms = 5000) {
  act(() => {
    useGameState.getState().applyEffect('p1', { effectType: 'silenced', value: 0, durationMs: ms, remainingMs: ms });
  });
}

const buttons = () => screen.queryAllByTestId('action-button') as HTMLButtonElement[];
const names = () => buttons().map(b => b.getAttribute('aria-label'));
const button = (name: RegExp) => screen.getByRole('button', { name });
const off = (el: HTMLElement) => el.getAttribute('aria-disabled') === 'true';
const caption = () => screen.getByTestId('ability-caption').textContent;
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

beforeEach(() => {
  vi.useFakeTimers();
  emit.mockClear();
  socketEmit.mockClear();
  useAbilities.setState({ cooldowns: new Map(), pendingAbility: null });
  useClassMastery.setState({ masteryData: {} });
  useItemStore.setState({ inventory: new Map(), pendingItem: null });
  useQuality.setState({ animations: 'full' });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('ActionButtons', () => {
  it.each(Object.keys(CLASS_ABILITY_CONFIGS))('shows four buttons in one order for a %s', avatar => {
    seed(avatar);
    render(<ActionButtons />);
    const { ability_1, ability_2 } = CLASS_ABILITY_CONFIGS[avatar as keyof typeof CLASS_ABILITY_CONFIGS];
    expect(names()).toEqual([
      `${ability_1.name}. Locked until ${ability_1.tier}`,
      `${ability_2.name}. Locked until ${ability_2.tier}`,
      avatar === 'cleric' ? 'Heal party' : 'Special attack',
      'Items, none held',
    ]);
  });

  it('splits them into the two tutorial targets', () => {
    seed();
    const { container } = render(<ActionButtons />);
    const inside = (hint: string) =>
      container.querySelectorAll(`[data-hint-target="${hint}"] [data-testid="action-button"]`).length;
    expect(inside('ability-bar')).toBe(3);
    expect(inside('item-bar')).toBe(1);
  });

  it('is not there for a spectator or outside battle', () => {
    seed('warrior', { team: 'spectators' });
    const first = render(<ActionButtons />);
    expect(first.container.innerHTML).toBe('');
    first.unmount();
    seed('warrior', { phase: 'reveal' });
    expect(render(<ActionButtons />).container.innerHTML).toBe('');
  });

  it('keeps a locked ability in place, names it on a press and sends nothing', () => {
    seed();
    render(<ActionButtons />);
    const locked = button(/^Shield Bash\. Locked until Expert$/);
    expect(off(locked)).toBe(true);
    fireEvent.click(locked);
    expect(caption()).toBe('Shield Bash');
    expect(socketEmit).not.toHaveBeenCalled();
  });

  it('sends an unlocked ability once until the answer', () => {
    useClassMastery.setState({ masteryData: { warrior: { classXP: 9999, currentTier: 'Master' } } });
    seed();
    render(<ActionButtons />);
    const bash = button(/^Shield Bash$/);
    fireEvent.click(bash);
    fireEvent.click(bash);
    expect(socketEmit.mock.calls).toEqual([['use_ability', { abilityId: 'warrior_shield_bash' }]]);
    expect(off(bash)).toBe(true);
  });

  it.each([
    [[], 'Items, none held', 'x0'],
    [[['shield', 2], ['bomb', 5]], 'Items, 7 held', 'x7'],
  ])('names the Items button by what is held: %j', (items, label, count) => {
    useItemStore.setState({ inventory: new Map(items as any) });
    seed();
    render(<ActionButtons />);
    const itemsButton = button(/^Items,/);
    expect(itemsButton.getAttribute('aria-label')).toBe(label);
    expect(itemsButton.getAttribute('aria-haspopup')).toBe('dialog');
    expect(itemsButton.textContent).toBe(count);
    expect(itemsButton.className.includes('opacity-50')).toBe(count === 'x0');
    expect(off(itemsButton)).toBe(false);
    fireEvent.click(itemsButton);
    expect(screen.getByRole('dialog', { name: 'Items' })).toBeTruthy();
    expect(caption()).toBe('Items');
    expect(socketEmit).not.toHaveBeenCalled();
  });

  it('opens the items while silenced and downed', () => {
    seed();
    useGameState.setState(s => ({
      currentLobby: { ...s.currentLobby!, playerCombatStates: { p1: { hp: 0, maxHp: 100, isDowned: true } } } as any,
    }));
    render(<ActionButtons />);
    silence();
    const items = button(/^Items,/);
    expect(off(items)).toBe(false);
    fireEvent.click(items);
    expect(screen.getByRole('dialog', { name: 'Items' })).toBeTruthy();
  });

  it('closes the items panel when the fight ends, and keeps it closed', () => {
    seed();
    render(<ActionButtons />);
    fireEvent.click(button(/^Items,/));
    act(() => seed('warrior', { phase: 'reveal' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => seed());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('pulses for 200 ms when the total rises', () => {
    seed();
    render(<ActionButtons />);
    expect(button(/^Items,/).className).not.toContain('pa-pulse');
    act(() => { useItemStore.setState({ inventory: new Map([['bomb', 1]]) }); });
    expect(button(/^Items,/).className).toContain('pa-pulse');
    advance(200);
    expect(button(/^Items,/).className).not.toContain('pa-pulse');
  });

  it('does not pulse with reduced motion', () => {
    useQuality.setState({ animations: 'reduced' });
    seed();
    render(<ActionButtons />);
    act(() => { useItemStore.setState({ inventory: new Map([['bomb', 1]]) }); });
    expect(button(/^Items,/).className).not.toContain('pa-pulse');
  });

  it('shows the name for 1.5 seconds, counted from the last press', () => {
    seed();
    render(<ActionButtons />);
    expect(caption()).toBe('');
    fireEvent.click(button(/^Special attack$/));
    advance(1000);
    fireEvent.click(button(/^Shield Bash/));
    advance(1400);
    expect(caption()).toBe('Shield Bash');
    advance(100);
    expect(caption()).toBe('');
  });

  it('says what a held Items button does, without opening the panel', () => {
    useItemStore.setState({ inventory: new Map([['shield', 2]]) });
    seed();
    render(<ActionButtons />);
    const items = button(/^Items, 2 held$/);
    fireEvent.pointerDown(items, { button: 0 });
    advance(399);
    expect(screen.queryByRole('tooltip')).toBeNull();
    advance(1);
    expect(screen.getByRole('tooltip').textContent).toBe('ItemsTap to see and use your items.');
    fireEvent.pointerUp(items);
    fireEvent.click(items, { detail: 1 });
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();

    // The next tap and the keyboard work as usual.
    fireEvent.click(items, { detail: 0 });
    expect(screen.getByRole('dialog', { name: 'Items' })).toBeTruthy();
    expect(socketEmit).not.toHaveBeenCalled();
  });

  it('says when a held ability unlocks, and shows nothing on a quick tap', () => {
    seed();
    render(<ActionButtons />);
    const bash = button(/^Shield Bash/);
    fireEvent.pointerDown(bash, { button: 0 });
    advance(400);
    expect(screen.getByRole('tooltip').textContent).toContain('Locked until Expert');
    fireEvent.pointerCancel(bash);
    expect(screen.queryByRole('tooltip')).toBeNull();

    const special = button(/^Special attack$/);
    fireEvent.pointerDown(special, { button: 0 });
    advance(100);
    fireEvent.pointerUp(special);
    fireEvent.click(special, { detail: 1 });
    advance(1000);
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('cools the special for 5 seconds', () => {
    seed();
    render(<ActionButtons />);
    const special = button(/^Special attack$/);
    fireEvent.click(special);
    fireEvent.click(special);
    expect(emit.mock.calls).toEqual([['attack_boss', { damage: 32 }]]);
    expect(off(special)).toBe(true);
    // Whole seconds in the icon's place: both don't fit on the button.
    expect(special.textContent).toBe('5');
    expect(special.querySelector('svg')).toBeNull();
    advance(5000);
    expect(off(special)).toBe(false);
    expect(special.querySelector('svg')).not.toBeNull();
  });

  it('locks a silenced Cleric out of Heal party and the abilities', () => {
    useClassMastery.setState({ masteryData: { cleric: { classXP: 9999, currentTier: 'Master' } } });
    seed('cleric');
    render(<ActionButtons />);
    silence();
    const heal = button(/^Heal party\. Silenced, 5s left$/);
    expect(off(heal)).toBe(true);
    expect(off(button(/^Greater Heal\. Silenced/))).toBe(true);
    fireEvent.click(heal);
    expect(emit).not.toHaveBeenCalled();
    expect(caption()).toBe('Heal party');
    expect(screen.getAllByRole('status').map(el => el.textContent)).toContain(
      'You are silenced. Abilities unlock in 5 seconds.',
    );
    advance(5000);
    fireEvent.click(button(/^Heal party$/));
    expect(emit.mock.calls).toEqual([['heal_party']]);
  });

  it('leaves a silenced Warrior the special attack', () => {
    useClassMastery.setState({ masteryData: { warrior: { classXP: 9999, currentTier: 'Master' } } });
    seed();
    render(<ActionButtons />);
    silence();
    expect(off(button(/^Shield Bash\. Silenced/))).toBe(true);
    const special = button(/^Special attack$/);
    expect(off(special)).toBe(false);
    fireEvent.click(special);
    expect(emit.mock.calls).toEqual([['attack_boss', { damage: 32 }]]);
  });

  it("sends a Bard's special at the boss, never a revive, with a teammate down", () => {
    seed('bard', { downed: true });
    render(<ActionButtons />);
    fireEvent.click(button(/^Special attack$/));
    expect(emit.mock.calls).toEqual([['attack_boss', { damage: 20 }]]);
  });

  it('tells a drained player once', () => {
    seed();
    render(<ActionButtons />);
    act(() => {
      useGameState.getState().applyEffect('p1', { effectType: 'drained', value: 25, durationMs: 6000, remainingMs: 6000 });
    });
    expect(screen.getAllByRole('status').map(el => el.textContent)).toContain(
      'You are drained. 25% less damage for 6 seconds.',
    );
  });
});

describe('YourButtons', () => {
  const rows = () => screen.getAllByRole('listitem').map(li => li.textContent ?? '');

  it('lists the abilities, the special and the held items with counts', () => {
    useClassMastery.setState({ masteryData: { wizard: { classXP: 0, currentTier: 'Expert' } } });
    useItemStore.setState({ inventory: new Map([['cleanse', 2], ['heal_potion', 1]]) });
    seed('wizard');
    render(<YourButtons />);
    expect(rows()).toHaveLength(5);
    expect(rows()[0]).toContain(CLASS_ABILITY_CONFIGS.wizard.ability_1.description);
    expect(rows()[0]).not.toContain('Locked');
    expect(rows()[1]).toContain('Locked until Master');
    expect(rows()[2]).toContain('Special attack');
    expect(rows()[3]).toContain('Heal Potion x1');
    expect(rows()[4]).toContain('Cleanse x2');
  });

  it('says how to get an item when you hold none', () => {
    seed('wizard');
    render(<YourButtons />);
    expect(rows()).toHaveLength(4);
    expect(rows()[3]).toBe('ItemsYou get one when a ticket closes.');
  });
});
