import { render, act, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { useAbilities } from '@/lib/stores/useAbilities';
import { useClassMastery } from '@/lib/stores/useClassMastery';
import { AbilityBar } from './AbilityBar';

const activateAbility = vi.fn();

function applyEffect(effectType: 'silenced' | 'drained', durationMs: number, value = 0, playerId = 'p1') {
  act(() => {
    useGameState.getState().applyEffect(playerId, { effectType, value, durationMs, remainingMs: durationMs });
  });
}

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

describe('AbilityBar silence (Phase 59 D-08)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    activateAbility.mockClear();
    useGameState.setState({
      currentPlayer: { id: 'p1', avatar: 'warrior', team: 'developers', name: 'Tester' },
      currentLobby: { id: 'l1', gamePhase: 'battle' },
      activeEffects: {},
    } as any);
    useAbilities.setState({ cooldowns: new Map(), pendingAbility: null, activateAbility });
    useClassMastery.setState({ masteryData: { warrior: { classXP: 9999, currentTier: 'Master' } } });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const abilityButtons = (container: HTMLElement) =>
    Array.from(container.querySelectorAll<HTMLButtonElement>('button:not([data-testid])'));

  it('locks both buttons, counts down and unlocks by itself', () => {
    const { container } = render(<AbilityBar />);
    applyEffect('silenced', 5000);

    for (const seconds of [5, 4, 3, 2, 1]) {
      const buttons = abilityButtons(container);
      expect(buttons).toHaveLength(2);
      for (const button of buttons) {
        expect(button.disabled).toBe(true);
        expect(button.textContent).toContain(`\u{1F910}${seconds}`);
      }
      advance(1000);
    }

    for (const button of abilityButtons(container)) {
      expect(button.disabled).toBe(false);
      expect(button.textContent).not.toContain('\u{1F910}');
      expect(button.getAttribute('aria-label')).toBeNull();
    }
    expect(vi.getTimerCount()).toBe(0);
  });

  it('dims with the overlay, not by fading the button, and a click does nothing', () => {
    const { container } = render(<AbilityBar />);
    applyEffect('silenced', 5000);

    for (const button of abilityButtons(container)) {
      expect(button.className).not.toContain('opacity-50');
      expect(button.className).toContain('cursor-not-allowed');
      fireEvent.click(button);
    }
    expect(activateAbility).not.toHaveBeenCalled();
  });

  it('keeps the lock on a tier-locked button', () => {
    useClassMastery.setState({ masteryData: { warrior: { classXP: 0, currentTier: 'Expert' } } });
    const { container } = render(<AbilityBar />);
    applyEffect('silenced', 5000);

    const [open, locked] = abilityButtons(container);
    expect(open.textContent).toContain('\u{1F910}');
    expect(locked.textContent).toContain('\u{1F512}');
    expect(locked.textContent).not.toContain('\u{1F910}');
    expect(locked.getAttribute('aria-label')).toBeNull();
    expect(locked.className).toContain('opacity-50');
  });

  it('shows a cooldown again when it outlasts the silence', () => {
    useAbilities.getState().startCooldown('warrior_shield_bash', 15000, Date.now() + 15000);
    const { container } = render(<AbilityBar />);
    applyEffect('silenced', 5000);

    const button = () => abilityButtons(container)[0];
    expect(button().textContent).toContain('\u{1F910}5');
    expect(button().textContent).not.toContain('15s');

    advance(5100);
    expect(button().textContent).not.toContain('\u{1F910}');
    expect(button().textContent).toContain('10s');
    expect(button().disabled).toBe(true);
    expect(button().className).toContain('opacity-50');
  });

  it('shows one caption and names each button with the time left', () => {
    const { getAllByText, getByRole, queryByText } = render(<AbilityBar />);
    applyEffect('silenced', 5000);

    expect(getAllByText('Silenced 5s')).toHaveLength(1);
    for (const name of ['Shield Bash', 'Berserker Rage']) {
      const button = getByRole('button', { name: `${name}. Silenced, 5s left` });
      expect(button.getAttribute('title')).toBe(`${name}. Silenced, 5s left`);
    }
    advance(5000);
    expect(queryByText(/^Silenced \d/)).toBeNull();
  });

  it('tells the silenced player once', () => {
    const { getAllByRole } = render(<AbilityBar />);
    const spoken = () => getAllByRole('status').map(el => el.textContent).filter(Boolean);
    expect(spoken()).toEqual([]);

    applyEffect('silenced', 5000);
    expect(spoken()).toEqual(['You are silenced. Abilities unlock in 5 seconds.']);
    advance(3000);
    expect(spoken()).toEqual(['You are silenced. Abilities unlock in 5 seconds.']);
    advance(2000);
    expect(spoken()).toEqual([]);
  });

  it('tells the drained player once and leaves the buttons alone', () => {
    const { getAllByRole, container, queryByText } = render(<AbilityBar />);
    const spoken = () => getAllByRole('status').map(el => el.textContent).filter(Boolean);

    applyEffect('drained', 6000, 25);
    expect(spoken()).toEqual(['You are drained. 25% less damage for 6 seconds.']);
    advance(3000);
    expect(spoken()).toEqual(['You are drained. 25% less damage for 6 seconds.']);
    expect(abilityButtons(container).every(b => !b.disabled)).toBe(true);
    expect(queryByText(/Silenced/)).toBeNull();
  });

  it('ignores another player\'s silence', () => {
    const { container, queryByText } = render(<AbilityBar />);
    applyEffect('silenced', 5000, 0, 'p2');

    expect(abilityButtons(container).every(b => !b.disabled)).toBe(true);
    expect(queryByText(/Silenced/)).toBeNull();
  });
});

describe('ability names', () => {
  it.each([
    ['ready', 'Master', false],
    ['cooling down', 'Master', true],
    ['locked', 'Novice', false],
  ] as const)('shows the full name while %s', (_label, tier, cooling) => {
    useGameState.setState({
      currentPlayer: { id: 'p1', avatar: 'cleric', team: 'developers', name: 'Tester' },
      currentLobby: { id: 'l1', gamePhase: 'battle' },
      activeEffects: {},
    } as any);
    useAbilities.setState({ cooldowns: new Map(), pendingAbility: null, activateAbility });
    useClassMastery.setState({ masteryData: { cleric: { classXP: 0, currentTier: tier } } });
    if (cooling) {
      useAbilities.getState().startCooldown('cleric_resurrection', 15000, Date.now() + 15000);
    }
    const { getAllByTestId } = render(<AbilityBar />);

    const names = getAllByTestId('ability-name');
    expect(names.map(n => n.textContent)).toEqual(['Greater Heal', 'Resurrection']);
    for (const name of names) expect(name.className).not.toContain('truncate');
  });
});
