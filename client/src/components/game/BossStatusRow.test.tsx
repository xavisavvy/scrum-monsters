import { render, renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGameState, BOSS_EFFECT_KEY, type SpecialWarning } from '@/lib/stores/useGameState';
import { BossStatusRow, SHOW_ORDINARY_WARNINGS, usePhasedOutSeconds } from './BossStatusRow';

const boss = { name: 'Heisenbug of 3 Challenges (2 Warriors)', sprite: 'heisenbug.png', phase: 2, maxPhases: 3, defeated: false, currentHealth: 500 };

const me = { id: 'p1', name: 'Me', team: 'developers', hasSubmittedScore: true };
const sam = { id: 'p2', name: 'Sam', team: 'developers', hasSubmittedScore: true };

function seed({ voted = true, team = 'developers', others = [sam] as object[] } = {}) {
  const self = { ...me, team, hasSubmittedScore: voted };
  useGameState.setState({
    currentPlayer: self as any,
    currentLobby: { boss, players: [self, ...others], playerCombatStates: {} } as any,
    specialWarning: null,
    telegraph: null,
    activeEffects: {},
  });
}

function warning(over: Partial<SpecialWarning> = {}): SpecialWarning {
  return {
    id: 'warning-1',
    kind: 'phase_out',
    targetIds: [],
    percent: 0,
    effectDurationMs: 3000,
    bossType: 'bug-hydra',
    ...over,
  };
}

function phasedOut(remainingMs: number) {
  const now = Date.now();
  return {
    effectType: 'phased_out',
    value: 0,
    durationMs: 3000,
    startedAt: now - (3000 - remainingMs),
    expiresAt: now + remainingMs,
  } as any;
}

const setWarning = (w: SpecialWarning | null) => act(() => useGameState.setState({ specialWarning: w }));

describe('BossStatusRow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    seed();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows "Phase N of M" in a 32px row when nothing is active', () => {
    const { getByTestId, getByText } = render(<BossStatusRow boss={boss} />);
    expect(getByTestId('boss-status-row').classList.contains('h-8')).toBe(true);
    expect(getByText('Phase 2 of 3').classList.contains('sr-only')).toBe(false);
  });

  it('shows the two warning lines and keeps the phase line for screen readers', () => {
    const { getByTestId, getByText } = render(<BossStatusRow boss={boss} />);
    setWarning(warning());
    expect(getByText('About to phase out')).toBeTruthy();
    expect(getByText('Attacks will miss')).toBeTruthy();
    expect(getByText('Phase 2 of 3').classList.contains('sr-only')).toBe(true);
    expect(getByTestId('boss-status-row').classList.contains('h-8')).toBe(true);
    setWarning(null);
    expect(getByText('Phase 2 of 3').classList.contains('sr-only')).toBe(false);
  });

  it('counts the phased-out chip down 3, 2, 1 and drops it at expiry', () => {
    useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: [phasedOut(3000)] } });
    const { getByTestId, queryByTestId, getByText, unmount } = render(<BossStatusRow boss={boss} />);
    const chip = () => getByTestId('boss-phased-chip');
    expect(chip().textContent).toContain('Phased out 3s');
    expect(chip().getAttribute('role')).toBe('img');
    expect(chip().getAttribute('aria-label')).toBe('Phased out, 3s left');
    expect(getByTestId('boss-status-row').classList.contains('h-8')).toBe(true);
    expect(getByText('Phase 2 of 3').classList.contains('sr-only')).toBe(true);
    act(() => void vi.advanceTimersByTime(1000));
    expect(chip().textContent).toContain('Phased out 2s');
    act(() => void vi.advanceTimersByTime(1000));
    expect(chip().textContent).toContain('Phased out 1s');
    act(() => void vi.advanceTimersByTime(1000));
    expect(queryByTestId('boss-phased-chip')).toBeNull();
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts a later phase-out at the right number', () => {
    // Every value the hook renders, including the first one, before its effect runs.
    const seen: (number | null)[] = [];
    renderHook(() => seen.push(usePhasedOutSeconds()));
    vi.setSystemTime(Date.now() + 12_000);
    act(() => useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: [phasedOut(3000)] } }));
    expect(new Set(seen)).toEqual(new Set([null, 3]));
  });

  it('stops ticking when unmounted mid-countdown', () => {
    useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: [phasedOut(3000)] } });
    const { unmount } = render(<BossStatusRow boss={boss} />);
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a warning wins over the chip', () => {
    useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: [phasedOut(3000)] } });
    const { queryByTestId, getByText } = render(<BossStatusRow boss={boss} />);
    setWarning(warning({ kind: 'silence', targetIds: ['p2'], effectDurationMs: 5000 }));
    expect(queryByTestId('boss-phased-chip')).toBeNull();
    expect(getByText('Silencing Sam')).toBeTruthy();
    expect(getByText('Abilities lock for 5s')).toBeTruthy();
  });

  it('keeps the phase line visible while only Slowed is active', () => {
    useGameState.setState({
      activeEffects: { [BOSS_EFFECT_KEY]: [{ ...phasedOut(3000), effectType: 'attack_slow' }] },
    });
    const { getByText, queryByTestId } = render(<BossStatusRow boss={boss} />);
    expect(getByText('Phase 2 of 3').classList.contains('sr-only')).toBe(false);
    expect(queryByTestId('boss-phased-chip')).toBeNull();
  });

  it('speaks a warning once, with full names', () => {
    seed({ others: [{ ...sam, name: 'Samantha Longname' }] });
    useGameState.setState({ currentLobby: { ...useGameState.getState().currentLobby!, boss } as any });
    const { getByRole, getByText } = render(<BossStatusRow boss={boss} />);
    setWarning(warning({ kind: 'drain', targetIds: ['p2'], percent: 25, effectDurationMs: 6000 }));
    const said = 'Heisenbug is draining Samantha Longname. 25% less damage for 6 seconds.';
    expect(getByText('Draining Samantha Lon…')).toBeTruthy();
    expect(getByRole('status').textContent).toBe(said);
    act(() => void vi.advanceTimersByTime(1000));
    expect(getByRole('status').textContent).toBe(said);
    setWarning(null);
    expect(getByRole('status').textContent).toBe('');
  });

  it('stays quiet for a viewer who has not voted, but still shows the warning', () => {
    seed({ voted: false });
    const { getByRole, getByText } = render(<BossStatusRow boss={boss} />);
    setWarning(warning());
    expect(getByText('About to phase out')).toBeTruthy();
    expect(getByRole('status').textContent).toBe('');
  });

  it('counts a spectator as voted', () => {
    seed({ voted: false, team: 'spectators' });
    const { getByRole } = render(<BossStatusRow boss={boss} />);
    setWarning(warning());
    expect(getByRole('status').textContent).toBe('Heisenbug is about to phase out. Attacks will miss.');
  });

  it('says "everyone" when every fighting player is targeted', () => {
    seed({ others: [sam, { id: 'p3', name: 'Watcher', team: 'spectators' }] });
    const { getByText } = render(<BossStatusRow boss={boss} />);
    setWarning(warning({ kind: 'drain', targetIds: ['p1', 'p2'], percent: 25, effectDurationMs: 6000 }));
    expect(getByText('Draining everyone')).toBeTruthy();
  });

  it('shows "a teammate" for an unknown target, never the ID', () => {
    const { getByText, container } = render(<BossStatusRow boss={boss} />);
    setWarning(warning({ kind: 'silence', targetIds: ['ghost-id-42'] }));
    expect(getByText('Silencing a teammate')).toBeTruthy();
    expect(container.textContent).not.toContain('ghost-id-42');
  });

  it('renders a name with markup as text', () => {
    seed({ others: [{ ...sam, name: '<b>x</b>' }] });
    const { getByText, container } = render(<BossStatusRow boss={boss} />);
    setWarning(warning({ kind: 'silence', targetIds: ['p2'] }));
    expect(getByText('Silencing <b>x</b>')).toBeTruthy();
    expect(container.querySelector('b')).toBeNull();
  });

  it('draws nothing for an ordinary telegraph', () => {
    expect(SHOW_ORDINARY_WARNINGS).toBe(false);
    useGameState.setState({
      telegraph: { message: 'The boss swings!', delayMs: 1200, visualEffect: 'shake' },
    });
    const { queryByText, getByText } = render(<BossStatusRow boss={boss} />);
    expect(queryByText('The boss swings!')).toBeNull();
    expect(getByText('Phase 2 of 3').classList.contains('sr-only')).toBe(false);
  });

  it('shows no chip for a defeated boss', () => {
    useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: [phasedOut(3000)] } });
    const { queryByTestId } = render(<BossStatusRow boss={{ ...boss, defeated: true }} />);
    expect(queryByTestId('boss-phased-chip')).toBeNull();
  });
});
