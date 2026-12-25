import { render, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGameState, BOSS_EFFECT_KEY, type SpecialWarning } from '@/lib/stores/useGameState';
import { BossStatusStrip } from './BossStatusStrip';

const boss = { name: 'Heisenbug', defeated: false };

const silence: SpecialWarning = {
  id: 'warning-1',
  kind: 'silence',
  targetIds: ['p2'],
  percent: 0,
  effectDurationMs: 5000,
  bossType: 'bug-hydra',
};

function phasedOut() {
  const now = Date.now();
  return { effectType: 'phased_out', value: 0, durationMs: 3000, startedAt: now, expiresAt: now + 3000 } as any;
}

function seed({ voted = true, team = 'developers', name = 'Samantha Longname' } = {}) {
  const me = { id: 'p1', name: 'Me', team, hasSubmittedScore: voted };
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: { boss, players: [me, { id: 'p2', name, team: 'developers' }], playerCombatStates: {} } as any,
    specialWarning: null,
    activeEffects: {},
  });
}

function resize(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: height });
}

const warn = () => act(() => useGameState.setState({ specialWarning: silence }));
const phase = () =>
  act(() => useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: [phasedOut()] } }));

const view = (panelOpen = true) => render(<BossStatusStrip panelOpen={panelOpen} panelWidth="50vw" />);

describe('BossStatusStrip', () => {
  const original = { width: window.innerWidth, height: window.innerHeight };

  beforeEach(() => {
    vi.useFakeTimers();
    seed();
  });
  afterEach(() => {
    vi.useRealTimers();
    resize(original.width, original.height);
  });

  it.each([
    ['375x667', 375, 667],
    ['667x375', 667, 375],
  ])('shows the short line, then the phased-out countdown, at %s', (_label, width, height) => {
    resize(width, height);
    const { queryByTestId } = view();
    expect(queryByTestId('boss-status-strip')).toBeNull();
    warn();
    expect(queryByTestId('boss-status-strip')?.textContent).toBe('Silencing Samantha L…');
    act(() => useGameState.setState({ specialWarning: null }));
    expect(queryByTestId('boss-status-strip')).toBeNull();
    phase();
    expect(queryByTestId('boss-status-strip')?.textContent).toContain('Phased out 3s');
    act(() => void vi.advanceTimersByTime(3000));
    expect(queryByTestId('boss-status-strip')).toBeNull();
  });

  it('stays hidden at 1280x720', () => {
    resize(1280, 720);
    const { queryByTestId } = view();
    warn();
    phase();
    expect(queryByTestId('boss-status-strip')).toBeNull();
  });

  it('follows a resize', () => {
    resize(1280, 720);
    const { queryByTestId } = view();
    warn();
    act(() => {
      resize(375, 667);
      window.dispatchEvent(new Event('resize'));
    });
    expect(queryByTestId('boss-status-strip')).toBeTruthy();
  });

  it('is hidden on a portrait phone until the player has voted', () => {
    resize(375, 667);
    seed({ voted: false });
    const { queryByTestId } = view();
    warn();
    expect(queryByTestId('boss-status-strip')).toBeNull();
    act(() => {
      const lobby = useGameState.getState().currentLobby!;
      useGameState.setState({
        currentLobby: {
          ...lobby,
          players: lobby.players.map(p => ({ ...p, hasSubmittedScore: true })),
        },
      });
    });
    expect(queryByTestId('boss-status-strip')).toBeTruthy();
  });

  it.each([
    ['a spectator on a portrait phone', 375, 667, { voted: false, team: 'spectators' }],
    ['a landscape phone before voting', 667, 375, { voted: false }],
  ])('shows for %s', (_label, width, height, player) => {
    resize(width, height);
    seed(player);
    const { queryByTestId } = view();
    warn();
    expect(queryByTestId('boss-status-strip')).toBeTruthy();
  });

  it.each([
    ['portrait, panel open', 375, 667, true, '8px'],
    ['landscape, panel open', 667, 375, true, 'calc(50vw + 8px)'],
    ['landscape, panel collapsed', 667, 375, false, '8px'],
  ])('sits clear of the voting panel in %s', (_label, width, height, open, right) => {
    resize(width, height);
    const { getByTestId } = view(open);
    warn();
    expect(getByTestId('boss-status-strip').style.right).toBe(right);
  });

  it('is decorative: hidden from screen readers, with no controls', () => {
    resize(375, 667);
    const { getByTestId } = view();
    warn();
    const strip = getByTestId('boss-status-strip');
    expect(strip.getAttribute('aria-hidden')).toBe('true');
    expect(strip.querySelector('button, a')).toBeNull();
    expect(strip.classList.contains('pointer-events-none')).toBe(true);
  });

  it('renders a name with markup as text', () => {
    resize(375, 667);
    seed({ name: '<b>x</b>' });
    const { getByTestId } = view();
    warn();
    expect(getByTestId('boss-status-strip').textContent).toBe('Silencing <b>x</b>');
    expect(getByTestId('boss-status-strip').querySelector('b')).toBeNull();
  });

  it('removes its timers and resize listener on unmount', () => {
    resize(375, 667);
    const removed = vi.spyOn(window, 'removeEventListener');
    const { unmount } = view();
    phase();
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(removed.mock.calls.some(c => c[0] === 'resize')).toBe(true);
    removed.mockRestore();
  });
});
