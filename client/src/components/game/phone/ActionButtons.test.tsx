import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLASS_ABILITY_CONFIGS } from '@shared/abilityTypes';
import { useAbilities } from '@/lib/stores/useAbilities';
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
});
afterEach(() => {
  vi.useRealTimers();
});

describe('ActionButtons', () => {
  it.each(Object.keys(CLASS_ABILITY_CONFIGS))('shows six buttons in one order for a %s', avatar => {
    seed(avatar);
    render(<ActionButtons />);
    const { ability_1, ability_2 } = CLASS_ABILITY_CONFIGS[avatar as keyof typeof CLASS_ABILITY_CONFIGS];
    expect(names()).toEqual([
      `${ability_1.name}. Locked until ${ability_1.tier}`,
      `${ability_2.name}. Locked until ${ability_2.tier}`,
      avatar === 'cleric' ? 'Heal party' : 'Special attack',
      'Heal Potion, 0 left',
      'Damage Boost, 0 left',
      'Shield Charm, 0 left',
    ]);
  });

  it('splits them into the two tutorial targets', () => {
    seed();
    const { container } = render(<ActionButtons />);
    const inside = (hint: string) =>
      container.querySelectorAll(`[data-hint-target="${hint}"] [data-testid="action-button"]`).length;
    expect(inside('ability-bar')).toBe(3);
    expect(inside('item-bar')).toBe(3);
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

  it('keeps an empty item in place and sends nothing', () => {
    seed();
    render(<ActionButtons />);
    const potion = button(/^Heal Potion, 0 left$/);
    expect(off(potion)).toBe(true);
    expect(potion.textContent).toContain('x0');
    fireEvent.click(potion);
    expect(caption()).toBe('Heal Potion');
    expect(socketEmit).not.toHaveBeenCalled();
  });

  it('sends an item once on a double tap', () => {
    useItemStore.setState({ inventory: new Map([['shield', 2]]) });
    seed();
    render(<ActionButtons />);
    const shield = button(/^Shield Charm, 2 left$/);
    fireEvent.click(shield);
    fireEvent.click(shield);
    expect(socketEmit.mock.calls).toEqual([['use_item', { itemType: 'shield' }]]);
    expect(off(shield)).toBe(true);
  });

  it('shows the name for 1.5 seconds, counted from the last press', () => {
    seed();
    render(<ActionButtons />);
    expect(caption()).toBe('');
    fireEvent.click(button(/^Special attack$/));
    advance(1000);
    fireEvent.click(button(/^Heal Potion/));
    advance(1400);
    expect(caption()).toBe('Heal Potion');
    advance(100);
    expect(caption()).toBe('');
  });

  it('says what a held button does, without using it', () => {
    useItemStore.setState({ inventory: new Map([['shield', 2]]) });
    seed();
    render(<ActionButtons />);
    const shield = button(/^Shield Charm, 2 left$/);
    fireEvent.pointerDown(shield, { button: 0 });
    advance(399);
    expect(screen.queryByRole('tooltip')).toBeNull();
    advance(1);
    expect(screen.getByRole('tooltip').textContent).toMatch(/^Shield Charm./);
    fireEvent.pointerUp(shield);
    fireEvent.click(shield, { detail: 1 });
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(socketEmit).not.toHaveBeenCalled();

    // The next tap and the keyboard work as usual.
    fireEvent.click(shield, { detail: 0 });
    expect(socketEmit).toHaveBeenCalledTimes(1);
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
  it('lists the six with descriptions and the tier a locked ability needs', () => {
    useClassMastery.setState({ masteryData: { wizard: { classXP: 0, currentTier: 'Expert' } } });
    useItemStore.setState({ inventory: new Map([['heal_potion', 1]]) });
    seed('wizard');
    render(<YourButtons />);
    const rows = screen.getAllByRole('listitem').map(li => li.textContent ?? '');
    expect(rows).toHaveLength(6);
    expect(rows[0]).toContain(CLASS_ABILITY_CONFIGS.wizard.ability_1.description);
    expect(rows[0]).not.toContain('Locked');
    expect(rows[1]).toContain('Locked until Master');
    expect(rows[2]).toContain('Special attack');
    expect(rows[3]).toContain('Heal Potion x1');
    expect(rows[5]).toContain('Shield Charm x0');
  });
});
