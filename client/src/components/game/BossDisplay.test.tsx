import { render, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGameState, BOSS_EFFECT_KEY } from '@/lib/stores/useGameState';
import { BossDisplay } from './BossDisplay';

vi.mock('@/lib/stores/useAudio', () => ({
  useAudio: () => ({ playExplosion: vi.fn(), fadeOutBossMusicSlowly: vi.fn() }),
}));
vi.mock('./ExplosionAnimation', () => ({ ExplosionAnimation: () => null }));

const boss = {
  id: 'b1',
  name: 'Bug Hydra',
  sprite: 'bug-hydra.png',
  currentHealth: 500,
  maxHealth: 1000,
  phase: 1,
  maxPhases: 3,
  defeated: false,
} as any;

function slow(remainingMs: number) {
  const now = Date.now();
  return {
    effectType: 'attack_slow',
    value: 0.5,
    durationMs: 10000,
    startedAt: now - (10000 - remainingMs),
    expiresAt: now + remainingMs,
  } as any;
}

describe.each([
  ['fullscreen', true],
  ['non-fullscreen', false],
])('BossDisplay (%s)', (_name, fullscreen) => {
  beforeEach(() => {
    vi.useFakeTimers();
    useGameState.setState({ bossCrit: null, activeEffects: {}, attackAnimations: [] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows CRIT! popup when bossCrit arrives, then clears', () => {
    const { queryByText } = render(<BossDisplay boss={boss} fullscreen={fullscreen} />);
    expect(queryByText(/CRIT!/)).toBeNull();
    act(() => {
      useGameState.setState({ bossCrit: { id: 'crit-1', amount: 40 } });
    });
    expect(queryByText('CRIT! 40')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1300);
    });
    expect(queryByText(/CRIT!/)).toBeNull();
  });

  it('replays on a new id but not for a crit present at mount', () => {
    useGameState.setState({ bossCrit: { id: 'old', amount: 10 } });
    const { queryByText } = render(<BossDisplay boss={boss} fullscreen={fullscreen} />);
    expect(queryByText(/CRIT!/)).toBeNull();
    act(() => {
      useGameState.setState({ bossCrit: { id: 'new', amount: 25 } });
    });
    expect(queryByText('CRIT! 25')).toBeTruthy();
  });

  it('shows the Slowed chip with seconds and hides it after expiry', () => {
    useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: [slow(6000)] } });
    const { getByTestId, queryByTestId } = render(<BossDisplay boss={boss} fullscreen={fullscreen} />);
    const chip = getByTestId('boss-slowed-chip');
    expect(chip.textContent).toMatch(/Slowed/);
    expect(chip.textContent).toContain('6s');
    act(() => {
      vi.advanceTimersByTime(6500);
    });
    expect(queryByTestId('boss-slowed-chip')).toBeNull();
  });

  it('announces the slow once, not every second', () => {
    useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: [slow(6000)] } });
    const { getByTestId, container } = render(<BossDisplay boss={boss} fullscreen={fullscreen} />);
    expect(getByTestId('boss-slowed-chip').getAttribute('role')).toBe('img');
    const live = container.ownerDocument.querySelector('[aria-live="polite"]');
    expect(live?.textContent).toBe('Boss slowed for 10 seconds');
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(live?.textContent).toBe('Boss slowed for 10 seconds');
    act(() => {
      vi.advanceTimersByTime(4500);
    });
    expect(live?.textContent).toBe('');
  });

  it('floats your own server-confirmed hit with its real damage', () => {
    const { queryByText } = render(<BossDisplay boss={boss} fullscreen={fullscreen} />);
    act(() => {
      useGameState.setState({
        attackAnimations: [
          { id: 'h1', playerId: 'p1', damage: 37, timestamp: Date.now(), x: 0, y: 10, kind: 'boss_hit' },
        ],
      });
    });
    expect(queryByText('-37')).toBeTruthy();
  });

  it('ignores the boss hitting players (no boss_hit kind)', () => {
    const { queryByText } = render(<BossDisplay boss={boss} fullscreen={fullscreen} />);
    act(() => {
      useGameState.setState({
        attackAnimations: [{ id: 'b1', playerId: 'boss', damage: 3, timestamp: Date.now(), x: 50, y: 50 }],
      });
    });
    expect(queryByText('-3')).toBeNull();
  });

  it('does not number a crit hit twice (the CRIT! popup shows it)', () => {
    const { queryByText } = render(<BossDisplay boss={boss} fullscreen={fullscreen} />);
    act(() => {
      useGameState.setState({
        attackAnimations: [
          { id: 'h2', playerId: 'p1', damage: 48, timestamp: Date.now(), x: 0, y: 0, kind: 'boss_hit', isCrit: true },
        ],
      });
    });
    expect(queryByText('-48')).toBeNull();
  });

  it('shows the warning in the status row, with Slowed still beside the HP bar', () => {
    useGameState.setState({
      activeEffects: { [BOSS_EFFECT_KEY]: [slow(6000)] },
      specialWarning: {
        id: 'w1',
        kind: 'phase_out',
        targetIds: [],
        percent: 0,
        effectDurationMs: 3000,
        bossType: 'bug-hydra',
      },
    });
    const { getByTestId, getByText } = render(<BossDisplay boss={boss} fullscreen={fullscreen} />);
    expect(getByTestId('boss-status-row').textContent).toContain('About to phase out');
    expect(getByTestId('boss-status-row').classList.contains('h-8')).toBe(true);
    expect(getByTestId('boss-slowed-chip')).toBeTruthy();
    act(() => useGameState.setState({ specialWarning: null }));
  });

  it('shows no chip without attack_slow', () => {
    const { queryByTestId } = render(<BossDisplay boss={boss} fullscreen={fullscreen} />);
    expect(queryByTestId('boss-slowed-chip')).toBeNull();
  });
});

describe('boss card bottom variable', () => {
  const VAR = '--boss-card-bottom';
  let bottom = 211;
  let rectSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    bottom = 211;
    useGameState.setState({ bossCrit: null, activeEffects: {}, attackAnimations: [] });
    rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ bottom, top: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect,
    );
  });
  afterEach(() => {
    rectSpy.mockRestore();
    vi.unstubAllGlobals();
    document.documentElement.style.removeProperty(VAR);
  });

  it('publishes the fullscreen card bottom and clears it on unmount', () => {
    const { unmount } = render(<BossDisplay boss={boss} fullscreen />);
    expect(document.documentElement.style.getPropertyValue(VAR)).toBe('211px');
    unmount();
    expect(document.documentElement.style.getPropertyValue(VAR)).toBe('');
  });

  it('republishes when the card resizes', () => {
    let cb: (() => void) | null = null;
    class FakeRO {
      constructor(c: () => void) {
        cb = c;
      }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', FakeRO);
    render(<BossDisplay boss={boss} fullscreen />);
    bottom = 243;
    act(() => {
      cb?.();
    });
    expect(document.documentElement.style.getPropertyValue(VAR)).toBe('243px');
  });

  it('never sets the variable for the non-fullscreen view', () => {
    render(<BossDisplay boss={boss} />);
    expect(document.documentElement.style.getPropertyValue(VAR)).toBe('');
  });

  it('still publishes once without ResizeObserver', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    expect(() => render(<BossDisplay boss={boss} fullscreen />)).not.toThrow();
    expect(document.documentElement.style.getPropertyValue(VAR)).toBe('211px');
  });
});
