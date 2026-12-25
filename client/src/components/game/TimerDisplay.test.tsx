import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { BOSS_INTRO_MS } from '@shared/bossTypes';
import { TimerDisplay } from './TimerDisplay';
import { useGameState } from '@/lib/stores/useGameState';

const T = new Date('2026-01-01T12:00:00Z').getTime();

function seed(opts: { enabled?: boolean; phase?: string; startedAt?: number | null; durationMs?: number }) {
  const { enabled = true, phase = 'battle', startedAt = T, durationMs = 300000 } = opts;
  useGameState.setState({
    currentLobby: {
      id: 'l1',
      gamePhase: phase,
      timerSettings: { enabled, durationMinutes: 5 },
      currentTimer: startedAt === null ? undefined : { startedAt, durationMs, isActive: true },
    } as any,
  });
}

describe('TimerDisplay', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T);
  });
  afterEach(() => {
    vi.useRealTimers();
    useGameState.setState({ currentLobby: null } as any);
  });

  it('renders nothing when the host timer is disabled', () => {
    seed({ enabled: false });
    render(<TimerDisplay />);
    expect(screen.queryByTestId('voting-timer')).toBeNull();
  });

  it('shows the countdown and ticks down in battle', () => {
    seed({});
    render(<TimerDisplay />);
    expect(screen.getByTestId('voting-timer').textContent).toContain('05:00');
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.getByTestId('voting-timer').textContent).toContain('04:56');
  });

  it('is pinned to the corner by default and in the page flow when inline', () => {
    seed({});
    const { unmount } = render(<TimerDisplay />);
    expect(screen.getByTestId('voting-timer').className).toContain('fixed');
    unmount();
    render(<TimerDisplay inline />);
    const inline = screen.getByTestId('voting-timer');
    expect(inline.className).not.toContain('fixed');
    expect(inline.getAttribute('style')).toBeNull();
  });

  it('renders nothing outside battle', () => {
    seed({ phase: 'discussion' });
    render(<TimerDisplay />);
    expect(screen.queryByTestId('voting-timer')).toBeNull();
  });

  it('hides when the phase leaves battle', () => {
    seed({});
    render(<TimerDisplay />);
    expect(screen.getByTestId('voting-timer')).toBeTruthy();
    act(() => {
      seed({ phase: 'discussion' });
    });
    expect(screen.queryByTestId('voting-timer')).toBeNull();
  });

  it('computes remaining time from startedAt on reconnect', () => {
    seed({ startedAt: T - 4 * 60000 });
    render(<TimerDisplay />);
    expect(screen.getByTestId('voting-timer').textContent).toContain('01:00');
  });

  it('uses urgent and critical styling', () => {
    seed({ startedAt: T - 250000 });
    const { unmount } = render(<TimerDisplay />);
    expect(screen.getByTestId('voting-timer').className).toContain('bg-yellow-900');
    unmount();
    seed({ startedAt: T - 280000 });
    render(<TimerDisplay />);
    expect(screen.getByTestId('voting-timer').className).toContain('bg-red-900');
  });

  it('reads the full time, and no more, while the start is still ahead', () => {
    seed({ startedAt: T + BOSS_INTRO_MS, durationMs: 180000 });
    render(<TimerDisplay />);
    const timer = () => screen.getByTestId('voting-timer').textContent;
    expect(timer()).toContain('03:00');
    act(() => {
      vi.advanceTimersByTime(BOSS_INTRO_MS);
    });
    expect(timer()).toContain('03:00');
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(timer()).toContain('02:58');
  });

  it('restarts at full duration when the timer is re-armed', () => {
    seed({});
    render(<TimerDisplay />);
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(screen.getByTestId('voting-timer').textContent).toContain('04:50');
    act(() => {
      seed({ startedAt: T + 10000 });
    });
    expect(screen.getByTestId('voting-timer').textContent).toContain('05:00');
  });
});
