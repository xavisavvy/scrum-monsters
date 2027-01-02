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

  const cue = (el: HTMLElement) => el.querySelector('[data-testid="downed-cue"]')?.textContent;

  it('tells a desktop player which healers and that a token works, in registry order', () => {
    const { container } = render(<DownedOverlay reviveEndsAt={T + 10000} />);
    expect(cue(container)).toBe('A healer can revive you: Bard, Paladin or Cleric. So can a Revive Token.');
  });

  it('uses the shorter sentence on a phone', () => {
    const { container } = render(<DownedOverlay reviveEndsAt={T + 10000} compact />);
    expect(cue(container)).toBe('Healers and Revive Tokens can revive you.');
  });

  it.each([false, true])('names only the healers once already revived (compact: %s)', compact => {
    const { container } = render(<DownedOverlay reviveEndsAt={T + 10000} compact={compact} alreadyRevived />);
    expect(cue(container)).toBe('A healer can revive you: Bard, Paladin or Cleric');
    expect(container.textContent).not.toContain('token');
  });

  it.each([false, true])('never names the Artificer (compact: %s)', compact => {
    const { container } = render(<DownedOverlay reviveEndsAt={T + 10000} compact={compact} />);
    expect(container.textContent).not.toContain('Artificer');
  });

  it('compact sits at the top of its box, marked as over the boss, with no text under 12px', () => {
    const { getByTestId } = render(<DownedOverlay reviveEndsAt={T + 10000} compact />);
    const banner = getByTestId('downed-overlay');
    expect(banner.getAttribute('data-over-boss')).toBe('');
    expect(banner.className).toContain('top-1');
    expect(banner.className).toContain('pointer-events-none');
    expect(banner.textContent).toContain('Healers and Revive Tokens can revive you.');
    expect(banner.innerHTML).not.toMatch(/text-(lg|xl|\[)/);
  });

  it('is not marked as over the boss on desktop', () => {
    const { getByTestId } = render(<DownedOverlay />);
    expect(getByTestId('downed-overlay').hasAttribute('data-over-boss')).toBe(false);
    expect(getByTestId('downed-overlay').className).toContain('top-6');
  });
});
