import { render, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DownedOverlay } from './DownedOverlay';

describe('DownedOverlay', () => {
  const T = new Date('2026-12-10T12:00:00Z').getTime();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the heading, a 10s countdown and the healer cue', () => {
    const { getByTestId, container } = render(<DownedOverlay reviveEndsAt={T + 10000} />);
    expect(getByTestId('downed-overlay').textContent).toContain("You're down!");
    expect(getByTestId('downed-countdown').textContent).toBe('10');
    expect(container.textContent).toContain('Cleric');
    expect(container.textContent).toContain('Bard');
    expect(container.textContent).toContain('Paladin');
  });

  it('counts down as time passes', () => {
    const { getByTestId } = render(<DownedOverlay reviveEndsAt={T + 10000} />);
    act(() => { vi.advanceTimersByTime(4000); });
    expect(getByTestId('downed-countdown').textContent).toBe('6');
  });

  it('says the player is knocked out once the window has passed', () => {
    const { queryByTestId, container } = render(<DownedOverlay reviveEndsAt={T + 10000} />);
    act(() => { vi.advanceTimersByTime(10500); });
    expect(queryByTestId('downed-countdown')).toBeNull();
    expect(container.textContent).toContain("You've been knocked out of this fight.");
  });

  it('without reviveEndsAt shows the heading and cue but no countdown', () => {
    const { queryByTestId, container } = render(<DownedOverlay />);
    expect(container.textContent).toContain("You're down!");
    expect(container.textContent).toContain('A healer can revive you');
    expect(queryByTestId('downed-countdown')).toBeNull();
  });
});
