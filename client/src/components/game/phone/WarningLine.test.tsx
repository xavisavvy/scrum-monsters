import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState, BOSS_EFFECT_KEY } from '@/lib/stores/useGameState';
import { WarningLine } from './WarningLine';

const effect = (effectType: string, ms: number) => ({
  effectType,
  value: 0.5,
  durationMs: ms,
  startedAt: Date.now(),
  expiresAt: Date.now() + ms,
}) as any;

const warning = {
  id: 'w1',
  kind: 'phase_out',
  targetIds: [],
  percent: 0,
  effectDurationMs: 3000,
  bossType: 'heisenbug',
} as any;

function seed({ voted = false, team = 'developers', defeated = false } = {}) {
  const me = { id: 'p1', name: 'Me', team, avatar: 'wizard', hasSubmittedScore: voted };
  useGameState.setState({
    specialWarning: null,
    activeEffects: {},
    currentPlayer: me as any,
    currentLobby: {
      id: 'L1',
      gamePhase: 'battle',
      players: [me],
      boss: { id: 'b', name: 'Boss', sprite: 'heisenbug.png', phase: 1, maxPhases: 2, defeated },
    } as any,
  });
}

const line = () => screen.getByTestId('warning-line').textContent;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  act(() => {
    vi.runOnlyPendingTimers();
  });
  vi.useRealTimers();
});

describe('WarningLine', () => {
  it('shows the first that applies: warning, silenced, phased out, slowed, phase', () => {
    seed();
    render(<WarningLine />);
    expect(line()).toBe('Phase 1 of 2');

    const boss = [effect('phased_out', 3000), effect('attack_slow', 4000)];
    act(() => useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: [boss[1]] } }));
    expect(line()).toBe('Slowed 4s');

    act(() => useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: boss } }));
    expect(line()).toBe('Phased out 3s');

    act(() =>
      useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: boss, p1: [effect('silenced', 4000)] } }),
    );
    expect(line()).toBe('Silenced 4s');
    expect(screen.getByTestId('warning-line').style.color).toMatch(/#ff6b6b|rgb\(255, 107, 107\)/);

    act(() => useGameState.setState({ specialWarning: warning }));
    expect(line()).not.toMatch(/Silenced|Phased|Slowed|Phase 1/);
    expect(line()).not.toBe('');
  });

  it('does not show a phase-out on a defeated boss', () => {
    seed({ defeated: true });
    useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: [effect('phased_out', 3000)] } });
    render(<WarningLine />);
    expect(line()).toBe('Phase 1 of 2');
  });

  it('counts down and goes back to the phase', () => {
    seed();
    useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: [effect('attack_slow', 2000)] } });
    render(<WarningLine />);
    expect(line()).toBe('Slowed 2s');
    expect(screen.getByText('Boss slowed for 2 seconds')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(line()).toBe('Slowed 1s');
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(line()).toBe('Phase 1 of 2');
    expect(screen.queryByText(/Boss slowed for/)).toBeNull();
  });

  it('keeps the spoken sentence quiet until you have voted', () => {
    seed();
    useGameState.setState({ specialWarning: warning });
    const { unmount } = render(<WarningLine />);
    expect(screen.getByRole('status').textContent).toBe('');
    unmount();

    seed({ voted: true });
    useGameState.setState({ specialWarning: warning });
    render(<WarningLine />);
    const spoken = screen.getByRole('status').textContent!;
    expect(spoken).toMatch(/Heisenbug/);
    expect(spoken).not.toBe(line());
  });

  it('speaks to a spectator, who has nothing to vote on', () => {
    seed({ team: 'spectators' });
    useGameState.setState({ specialWarning: warning });
    render(<WarningLine />);
    expect(screen.getByRole('status').textContent).toMatch(/Heisenbug/);
  });
});

describe('WarningLine with an exposed boss (Phase 60)', () => {
  const SPOKEN = 'Boss exposed for 8 seconds. It takes 25% more damage.';
  const exposed = (ms = 8000) => ({ ...effect('exposed', ms), value: 25 });
  const element = () => screen.getByTestId('warning-line');
  const apply = (boss: object[], own: object[] = []) =>
    act(() => useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: boss as any, p1: own as any } }));

  it('shows Exposed alone, in teal', () => {
    seed();
    render(<WarningLine />);
    apply([exposed(6000)]);
    expect(line()).toBe('Exposed 6s');
    expect(element().style.color).toMatch(/#2dd4bf|rgb\(45, 212, 191\)/i);
  });

  it('shares one short line with Slowed, teal then indigo', () => {
    seed();
    render(<WarningLine />);
    apply([effect('attack_slow', 4000), exposed(6000)]);
    expect(line()).toBe('Exposed 6s \u00b7 Slowed 4s');
    expect(line()!.length).toBeLessThanOrEqual(22);
    const [first, second] = element().querySelectorAll<HTMLElement>('span');
    expect(first.textContent).toBe('Exposed 6s');
    expect(first.style.color).toMatch(/#2dd4bf|rgb\(45, 212, 191\)/i);
    expect(second.textContent).toBe('Slowed 4s');
    expect(second.style.color).toMatch(/#c7d2fe|rgb\(199, 210, 254\)/i);
  });

  it('gives way to a special warning, Silenced and Phased out', () => {
    seed();
    render(<WarningLine />);
    const boss = [exposed(6000), effect('attack_slow', 4000)];
    apply([...boss, effect('phased_out', 3000)]);
    expect(line()).toBe('Phased out 3s');
    apply(boss, [effect('silenced', 4000)]);
    expect(line()).toBe('Silenced 4s');
    apply(boss);
    act(() => useGameState.setState({ specialWarning: warning }));
    expect(line()).not.toMatch(/Exposed|Slowed/);
  });

  it('announces each start once, apart from the other', () => {
    seed();
    render(<WarningLine />);
    apply([effect('attack_slow', 4000), exposed()]);
    const spoken = screen.getByText(SPOKEN);
    const slowed = screen.getByText('Boss slowed for 4 seconds');
    expect(spoken.getAttribute('aria-live')).toBe('polite');
    expect(slowed.getAttribute('aria-live')).toBe('polite');
    expect(spoken).not.toBe(slowed);
    act(() => void vi.advanceTimersByTime(3000));
    expect(spoken.textContent).toBe(SPOKEN);
    expect(element().closest('[aria-live]')).toBeNull();
    act(() => void vi.advanceTimersByTime(5500));
    expect(line()).toBe('Phase 1 of 2');
    expect(spoken.textContent).toBe('');
  });

  it('shows neither effect on a defeated boss', () => {
    seed({ defeated: true });
    render(<WarningLine />);
    apply([effect('attack_slow', 4000), exposed()]);
    expect(line()).toBe('Phase 1 of 2');
    expect(screen.queryByText(SPOKEN)).toBeNull();
    expect(screen.queryByText(/Boss slowed for/)).toBeNull();
  });
});
