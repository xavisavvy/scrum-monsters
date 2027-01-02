import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState, BOSS_EFFECT_KEY } from '@/lib/stores/useGameState';
import { createPhoneArena, PhoneArenaContext } from './phoneArena';
import { PhoneBossArea } from './PhoneBossArea';
import { BOSS_INTRO_TEXT } from '@shared/bossCopy';

const audio = vi.hoisted(() => ({ playExplosion: vi.fn(), fadeOutBossMusicSlowly: vi.fn() }));
vi.mock('@/lib/stores/useAudio', () => ({ useAudio: () => audio }));
vi.mock('../ExplosionAnimation', () => ({ ExplosionAnimation: () => null }));

const boss = {
  id: 'b1',
  name: 'Bug Hydra (1 ticket, 1 player)',
  sprite: 'bug-hydra.png',
  currentHealth: 500,
  maxHealth: 1000,
  phase: 1,
  maxPhases: 2,
  defeated: false,
} as any;

function seed(phase = 'battle', { team = 'developers', boss: theBoss = boss } = {}) {
  const me = { id: 'p1', name: 'Me', team, avatar: 'wizard' };
  useGameState.setState({
    attackAnimations: [],
    bossCrit: null,
    specialWarning: null,
    activeEffects: {},
    currentPlayer: me as any,
    currentLobby: { id: 'L1', gamePhase: phase, players: [me], boss: theBoss } as any,
  });
}

function show() {
  const arena = createPhoneArena(() => {});
  const tap = vi.fn();
  arena.onSpriteTap.current = tap;
  const view = render(
    <PhoneArenaContext.Provider value={arena}>
      <PhoneBossArea />
    </PhoneArenaContext.Provider>,
  );
  return { arena, tap, ...view };
}

const hit = (id: string, kind = 'boss_hit') => ({
  id, kind, playerId: 'p1', damage: 12, x: 0, y: 0, timestamp: Date.now(),
});

beforeEach(() => {
  vi.useFakeTimers();
  audio.playExplosion.mockClear();
  audio.fadeOutBossMusicSlowly.mockClear();
});
afterEach(() => {
  act(() => {
    vi.runOnlyPendingTimers();
  });
  vi.useRealTimers();
});

describe('PhoneBossArea', () => {
  it('shows the short name, the HP bar and the warning line', () => {
    seed();
    show();
    expect(screen.getByTestId('boss-name').textContent).toBe('Bug Hydra');
    expect(screen.getByRole('progressbar', { name: 'Bug Hydra HP' }).textContent).toBe('500/1000 HP');
    expect(screen.getByTestId('boss-hp').getAttribute('data-hint-target')).toBe('boss-health');
    expect(screen.getByTestId('warning-line').textContent).toBe('Phase 1 of 2');
    expect(screen.queryByText(/Hit Tab/)).toBeNull();
  });

  it('keeps the intro text for screen readers', () => {
    seed('battle', { boss: { ...boss, sprite: 'heisenbug.png' } });
    show();
    expect(screen.getByText(BOSS_INTRO_TEXT.heisenbug!).className).toBe('sr-only');
  });

  it('draws nothing without a boss', () => {
    seed('battle', { boss: undefined as any });
    useGameState.setState({ currentLobby: { id: 'L1', gamePhase: 'battle', players: [] } as any });
    const { container } = show();
    expect(container.innerHTML).toBe('');
  });

  it('is one button, named for the attack, and registers as the sprite box', () => {
    seed();
    const { arena } = show();
    const button = screen.getByRole('button', { name: 'Attack Bug Hydra' });
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(button).toBe(screen.getByTestId('sprite-box'));
    expect(arena.spriteBoxRef.current).toBe(button);
  });

  it('is named Heal for a spectator', () => {
    seed('battle', { team: 'spectators' });
    show();
    expect(screen.getByRole('button', { name: 'Heal Bug Hydra' })).toBeTruthy();
  });

  it('sends one tap per pointer press, with its point, also when pressed on the image', () => {
    seed();
    const { tap } = show();
    const image = screen.getByAltText('Bug Hydra');
    screen.getByTestId('sprite-box').getBoundingClientRect = () => new DOMRect(0, 88, 375, 171);
    fireEvent.pointerDown(image, { button: 0, clientX: 40, clientY: 90 });
    fireEvent.click(image, { detail: 1 });
    expect(tap.mock.calls).toEqual([[{ x: 40, y: 90 }]]);
  });

  it('ignores a press the browser handed to the box from just outside it', () => {
    seed();
    const { tap } = show();
    const button = screen.getByRole('button', { name: 'Attack Bug Hydra' });
    button.getBoundingClientRect = () => new DOMRect(0, 88, 375, 171);
    // A finger on the warning line: phone browsers give the press to the nearest button.
    fireEvent.pointerDown(button, { button: 0, clientX: 187, clientY: 80 });
    fireEvent.click(button, { detail: 1 });
    expect(tap).not.toHaveBeenCalled();
  });

  it('sends one tap from the box centre for a keyboard press', () => {
    seed();
    const { tap } = show();
    const button = screen.getByRole('button', { name: 'Attack Bug Hydra' });
    button.getBoundingClientRect = () => new DOMRect(10, 100, 300, 200);
    fireEvent.click(button, { detail: 0 });
    expect(tap.mock.calls).toEqual([[{ x: 160, y: 200 }]]);
    // fireEvent returns false when the key's own click is prevented.
    expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true);
    expect(fireEvent.keyDown(button, { key: 'Enter', repeat: true })).toBe(false);
  });

  it.each(['reveal', 'discussion'])('is not a button in %s, and a tap does nothing', phase => {
    seed(phase);
    const { tap, arena } = show();
    expect(screen.queryByRole('button')).toBeNull();
    const box = screen.getByTestId('sprite-box');
    expect(arena.spriteBoxRef.current).toBe(box);
    fireEvent.pointerDown(box, { button: 0 });
    fireEvent.click(box);
    expect(tap).not.toHaveBeenCalled();
  });

  it('plays one explosion for one boss_hit and shows its damage over the boss', () => {
    seed();
    const { rerender, arena } = show();
    act(() => useGameState.setState({ attackAnimations: [hit('h1')] as any }));
    rerender(
      <PhoneArenaContext.Provider value={arena}>
        <PhoneBossArea />
      </PhoneArenaContext.Provider>,
    );
    expect(audio.playExplosion).toHaveBeenCalledTimes(1);
    expect(screen.getByText('-12').closest('[data-over-boss]')?.parentElement).toBe(screen.getByTestId('sprite-box'));
  });

  it('shows crit and miss popups over the boss', () => {
    seed();
    show();
    act(() =>
      useGameState.setState({
        bossCrit: { id: 'c1', amount: 40 },
        attackAnimations: [hit('m1', 'boss_miss')] as any,
      }),
    );
    for (const text of ['CRIT! 40', 'MISS']) {
      expect(screen.getByText(text).closest('[data-over-boss]')).toBeTruthy();
    }
  });

  it('replays a defeat in discussion, as desktop does, but not while revealing', () => {
    const dead = { ...boss, currentHealth: 0, defeated: true };
    seed('reveal', { boss: dead });
    const revealed = show();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(audio.playExplosion).not.toHaveBeenCalled();
    expect(audio.fadeOutBossMusicSlowly).not.toHaveBeenCalled();
    revealed.unmount();

    seed('discussion', { boss: dead });
    show();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(audio.playExplosion).toHaveBeenCalledTimes(4);
  });
});

describe('PhoneBossArea while the boss is exposed (Phase 60)', () => {
  const wrapper = () => screen.getByTestId('boss-hp');
  const apply = (effectType: string, ms = 8000) =>
    act(() =>
      useGameState.setState({
        activeEffects: {
          [BOSS_EFFECT_KEY]: [
            { effectType, value: 25, durationMs: ms, startedAt: Date.now(), expiresAt: Date.now() + ms } as any,
          ],
        },
      }),
    );
  const outlined = () => {
    expect(wrapper().style.outlineOffset).toBe('1px');
    for (const part of ['2px', 'solid', '#2DD4BF']) expect(wrapper().style.outline).toContain(part);
  };

  it('outlines the HP bar in teal until the window closes', () => {
    seed();
    show();
    apply('attack_slow');
    expect(wrapper().style.outline).toBe('');
    apply('exposed');
    outlined();
    act(() => void vi.advanceTimersByTime(8500));
    expect(wrapper().style.outline).toBe('');
  });

  it('keeps the outline while the line shows something else', () => {
    seed();
    show();
    apply('exposed');
    act(() =>
      useGameState.setState({
        specialWarning: {
          id: 'w1', kind: 'phase_out', targetIds: [], percent: 0, effectDurationMs: 3000, bossType: 'bug-hydra',
        } as any,
      }),
    );
    expect(screen.getByTestId('warning-line').textContent).not.toContain('Exposed');
    outlined();
  });

  it('has no outline on a defeated boss', () => {
    seed('battle', { boss: { ...boss, currentHealth: 0, defeated: true } });
    show();
    apply('exposed');
    expect(wrapper().style.outline).toBe('');
  });
});

describe('PhoneBossArea while you are down (Phase 60)', () => {
  const down = (revivedBy?: string) =>
    act(() =>
      useGameState.setState(state => ({
        currentLobby: {
          ...state.currentLobby!,
          playerCombatStates: { p1: { hp: 0, maxHp: 100, isDowned: true, revivedBy } },
        } as any,
      })),
    );

  it('says a healer or a Revive Token can revive you', () => {
    seed();
    show();
    down();
    expect(screen.getByTestId('downed-cue').textContent).toBe('Healers and Revive Tokens can revive you.');
  });

  it('names only the healers once you have been revived', () => {
    seed();
    show();
    down('p2');
    expect(screen.getByTestId('downed-cue').textContent).toBe('A healer can revive you: Bard, Paladin or Cleric');
  });
});
