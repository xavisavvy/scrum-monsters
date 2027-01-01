import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const emit = vi.fn();
const tiers: Record<string, string> = {};

let isConnected = true;
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: Object.assign(() => ({ emit }), { getState: () => ({ isConnected }) }),
}));
vi.mock('@/lib/stores/useGameState', () => {
  const game = { currentPlayer: { name: 'Host', avatar: 'bard' } };
  return { useGameState: Object.assign(() => game, { getState: () => game }) };
});
vi.mock('@/lib/stores/useClassMastery', () => ({
  useClassMastery: () => ({
    getMasteryForClass: (c: string) => (tiers[c] ? { currentTier: tiers[c] } : null),
  }),
}));
vi.mock('./MasteryProgressBar', () => ({ MasteryProgressBar: () => null }));

import { AvatarSelection } from './AvatarSelection';

let phone = true;
const listeners = new Set<() => void>();

function setPhone(next: boolean) {
  phone = next;
  act(() => listeners.forEach((listener) => listener()));
}

beforeEach(() => {
  phone = true;
  emit.mockClear();
  listeners.clear();
  for (const key of Object.keys(tiers)) delete tiers[key];
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return phone;
    },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }));
});

afterEach(() => vi.unstubAllGlobals());

const radio = (name: string) => screen.getByRole('radio', { name });

describe('AvatarSelection on a phone', () => {
  it('stays open when a change cannot be sent, and closes once it can', () => {
    const onDone = vi.fn();
    render(<AvatarSelection onDone={onDone} />);
    fireEvent.click(radio('Monk'));
    isConnected = false;
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(emit).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    expect(radio('Monk')).toBeChecked();
    isConnected = true;
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(emit).toHaveBeenCalledWith('select_avatar', { avatarClass: 'monk' });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('shows all eleven classes in a named radio group with Warrior picked', () => {
    render(<AvatarSelection />);
    const group = screen.getByRole('radiogroup', { name: 'Choose your class' });
    expect(within(group).getAllByRole('radio')).toHaveLength(11);
    expect(radio('Warrior')).toBeChecked();
    expect(screen.getByRole('heading', { level: 2, name: 'Warrior' })).toBeInTheDocument();
    expect(screen.getByText('Welcome, Host')).toBeInTheDocument();
    expect(group).toHaveAttribute('data-hint-target', 'avatar-grid');
    expect(screen.getByRole('button', { name: 'Confirm Avatar' })).toHaveAttribute('data-hint-target', 'avatar-confirm');
    expect(document.querySelector('.avatar-selection-grid, .avatar-card')).toBeNull();
  });

  it('adds the tier to the name of Expert and Master only', () => {
    Object.assign(tiers, { warrior: 'Master', bard: 'Expert', monk: 'Novice' });
    render(<AvatarSelection />);
    expect(radio('Warrior, Master').querySelector('.phone-avatar-star')).not.toBeNull();
    expect(radio('Bard, Expert').querySelector('.phone-avatar-star')).not.toBeNull();
    expect(radio('Monk').querySelector('.phone-avatar-star')).toBeNull();
  });

  it('moves the pick through all eleven with the arrow keys, wrapping at both ends', async () => {
    render(<AvatarSelection />);
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(11);
    expect(radios[10]).toBe(radio('Artificer'));

    const press = async (key: 'ArrowRight' | 'ArrowLeft', from: HTMLElement, to: HTMLElement) => {
      fireEvent.keyDown(from, { key });
      await waitFor(() => expect(to).toBeChecked());
      expect(to).toHaveFocus();
      fireEvent.keyUp(to, { key });
    };

    const start = radios.indexOf(radio('Warrior'));
    act(() => radios[start].focus());
    const visited = new Set<HTMLElement>();
    for (let step = 0; step < radios.length; step++) {
      const to = radios[(start + step + 1) % radios.length];
      await press('ArrowRight', radios[(start + step) % radios.length], to);
      visited.add(to);
    }
    expect(visited.size).toBe(11);
    expect(radio('Warrior')).toBeChecked();

    // Backwards off the first goes to the last, and forwards off it returns.
    act(() => radios[0].focus());
    await waitFor(() => expect(radios[0]).toHaveFocus());
    await press('ArrowLeft', radios[0], radio('Artificer'));
    await press('ArrowRight', radio('Artificer'), radios[0]);
  });

  it('sends select_avatar once, with the picked class', () => {
    render(<AvatarSelection />);
    fireEvent.click(radio('Bard'));
    expect(screen.getByRole('heading', { level: 2, name: 'Bard' })).toBeInTheDocument();
    expect(emit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Avatar' }));
    expect(emit.mock.calls).toEqual([['select_avatar', { avatarClass: 'bard' }]]);
  });

  it('keeps the pick when the width changes to desktop and back', () => {
    render(<AvatarSelection />);
    fireEvent.click(radio('Bard'));
    setPhone(false);
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.getByRole('heading', { level: 4, name: 'Bard' }).parentElement).toHaveClass('selected');
    setPhone(true);
    expect(radio('Bard')).toBeChecked();
  });
});
