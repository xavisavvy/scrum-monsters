import React from 'react';
import { render, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { PlayerCharacter } from './PlayerCharacter';

// Mock SpriteRenderer (image-asset-heavy; not relevant to damage-flash logic)
vi.mock('./SpriteRenderer', () => ({
  SpriteRenderer: () => <div data-testid="sprite-renderer" />,
}));

describe('PlayerCharacter damage flash (Phase 42-01 / FIX-04)', () => {
  const baseProps = {
    avatarClass: 'warrior' as const,
    playerName: 'Tester',
    position: { x: 100, y: 100 },
    onPositionChange: vi.fn(),
    onShoot: vi.fn(),
    isJumping: false,
    isDead: false,
    containerWidth: 800,
    containerHeight: 600,
    playerId: 'p1',
  };

  beforeEach(() => {
    useGameState.setState({
      currentLobby: {
        gamePhase: 'battle',
        playerCombatStates: { p1: { hp: 100, maxHp: 100 } },
      } as any,
    });
  });

  it('renders without crashing when combatState defaults apply', () => {
    const { container } = render(<PlayerCharacter {...baseProps} />);
    expect(container.querySelector('[data-damaged="false"]')).toBeTruthy();
  });

  it('sets data-damaged="true" when hp decrements', () => {
    const { container } = render(<PlayerCharacter {...baseProps} />);
    expect(container.querySelector('[data-damaged="false"]')).toBeTruthy();

    act(() => {
      useGameState.setState((s: any) => ({
        currentLobby: {
          ...s.currentLobby,
          playerCombatStates: { p1: { hp: 70, maxHp: 100 } },
        },
      }));
    });

    expect(container.querySelector('[data-damaged="true"]')).toBeTruthy();
  });

  it('floats this player\'s damage numbers over the avatar, not other players\'', () => {
    useGameState.setState({ pendingDamageEvents: [] } as any);
    const { queryByText } = render(<PlayerCharacter {...baseProps} />);
    act(() => {
      useGameState.getState().addPendingDamage({ id: 'd1', playerId: 'p1', amount: 4, position: { x: 0, y: 0 } });
      useGameState.getState().addPendingDamage({ id: 'd2', playerId: 'p2', amount: 9, position: { x: 0, y: 0 } });
    });
    expect(queryByText('-4')).toBeTruthy();
    expect(queryByText('-9')).toBeNull();
  });

  it('clears the damage number from the store when it finishes floating', () => {
    vi.useFakeTimers();
    try {
      useGameState.setState({ pendingDamageEvents: [] } as any);
      const { queryByText } = render(<PlayerCharacter {...baseProps} />);
      act(() => {
        useGameState.getState().addPendingDamage({ id: 'd3', playerId: 'p1', amount: 5, position: { x: 0, y: 0 }, type: 'heal' });
      });
      expect(queryByText('+5')).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(1100);
      });
      expect(queryByText('+5')).toBeNull();
      expect(useGameState.getState().pendingDamageEvents).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not flash your avatar for your own hit on the boss', () => {
    const { container } = render(<PlayerCharacter {...baseProps} />);
    act(() => {
      useGameState.setState({
        attackAnimations: [{ id: 'h1', playerId: 'p1', damage: 30, timestamp: Date.now(), x: 0, y: 0, kind: 'boss_hit' }],
      });
    });
    expect(container.querySelector('[data-damaged="false"]')).toBeTruthy();
  });

  it('clears data-damaged after 400ms timeout', async () => {
    vi.useFakeTimers();
    try {
      const { container } = render(<PlayerCharacter {...baseProps} />);

      act(() => {
        useGameState.setState((s: any) => ({
          currentLobby: {
            ...s.currentLobby,
            playerCombatStates: { p1: { hp: 70, maxHp: 100 } },
          },
        }));
      });
      expect(container.querySelector('[data-damaged="true"]')).toBeTruthy();

      act(() => {
        vi.advanceTimersByTime(450);
      });
      expect(container.querySelector('[data-damaged="false"]')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('PlayerCharacter shield block feedback', () => {
  const baseProps = {
    avatarClass: 'paladin' as const,
    playerName: 'Shieldy',
    position: { x: 100, y: 100 },
    onPositionChange: vi.fn(),
    onShoot: vi.fn(),
    isJumping: false,
    isDead: false,
    containerWidth: 800,
    containerHeight: 600,
    playerId: 'p1',
  };

  beforeEach(() => {
    useGameState.setState({
      shieldBlocks: {},
      currentLobby: {
        gamePhase: 'battle',
        playerCombatStates: { p1: { hp: 100, maxHp: 100 }, p2: { hp: 100, maxHp: 100 } },
      } as any,
    });
  });

  it('glows and floats "BLOCKED N" when this player\'s shield absorbs a hit, then clears', () => {
    vi.useFakeTimers();
    try {
      const { container, queryByText } = render(<PlayerCharacter {...baseProps} />);
      expect(container.querySelector('[data-shield-blocked="true"]')).toBeNull();

      act(() => {
        useGameState.getState().showShieldBlock('p1', { id: 's1', amount: 20 });
      });
      expect(container.querySelector('[data-shield-blocked="true"]')).toBeTruthy();
      expect(queryByText('BLOCKED 20')).toBeTruthy();

      act(() => {
        vi.advanceTimersByTime(1050);
      });
      expect(container.querySelector('[data-shield-blocked="true"]')).toBeNull();
      expect(queryByText('BLOCKED 20')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('ignores blocks on other players', () => {
    const { container, queryByText } = render(<PlayerCharacter {...baseProps} />);
    act(() => {
      useGameState.getState().showShieldBlock('p2', { id: 's2', amount: 30 });
    });
    expect(container.querySelector('[data-shield-blocked="true"]')).toBeNull();
    expect(queryByText('BLOCKED 30')).toBeNull();
  });

  it('does not replay a block that was already in the store when it mounted', () => {
    useGameState.getState().showShieldBlock('p1', { id: 'old', amount: 40 });
    const { container } = render(<PlayerCharacter {...baseProps} />);
    expect(container.querySelector('[data-shield-blocked="true"]')).toBeNull();
  });
});

describe('PlayerCharacter dodge popup and buff row (Phase 54)', () => {
  const baseProps = {
    avatarClass: 'rogue' as const,
    playerName: 'Dodger',
    position: { x: 100, y: 100 },
    onPositionChange: vi.fn(),
    onShoot: vi.fn(),
    isJumping: false,
    isDead: false,
    containerWidth: 800,
    containerHeight: 600,
    playerId: 'p1',
  };

  beforeEach(() => {
    useGameState.setState({
      dodges: {},
      activeEffects: {},
      currentLobby: {
        gamePhase: 'battle',
        playerCombatStates: { p1: { hp: 100, maxHp: 100 } },
      } as any,
    });
  });

  it('floats DODGE when a dodge arrives after mount, then clears', () => {
    vi.useFakeTimers();
    try {
      const { queryByText } = render(<PlayerCharacter {...baseProps} />);
      expect(queryByText('DODGE')).toBeNull();
      act(() => {
        useGameState.setState({ dodges: { p1: { id: 'dodge-p1-1' } } });
      });
      expect(queryByText('DODGE')).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(1050);
      });
      expect(queryByText('DODGE')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not replay a dodge already in the store at mount', () => {
    useGameState.setState({ dodges: { p1: { id: 'old' } } });
    const { queryByText } = render(<PlayerCharacter {...baseProps} />);
    expect(queryByText('DODGE')).toBeNull();
  });

  it('renders the buff row for its player', () => {
    const now = Date.now();
    useGameState.setState({
      activeEffects: {
        p1: [{ effectType: 'dodge', value: 1, durationMs: 10000, startedAt: now, expiresAt: now + 10000 }],
      } as any,
    });
    const { getByTestId } = render(<PlayerCharacter {...baseProps} />);
    expect(getByTestId('buff-icon-dodge')).toBeTruthy();
  });
});

describe('MAINT-06 perf guardrail: scoped selectors prevent spurious re-renders', () => {
  const baseProps = {
    avatarClass: 'warrior' as const,
    playerName: 'Tester',
    position: { x: 100, y: 100 },
    onPositionChange: vi.fn(),
    onShoot: vi.fn(),
    isJumping: false,
    isDead: false,
    containerWidth: 800,
    containerHeight: 600,
  };

  beforeEach(() => {
    useGameState.setState({
      currentLobby: {
        gamePhase: 'battle',
        playerCombatStates: { p1: { hp: 100, maxHp: 100 } },
      } as any,
      attackAnimations: [],
    });
  });

  it('does NOT re-render when boss HP changes (unrelated setLobby field)', () => {
    // TrackingWrapper subscribes to the same selectors as PlayerCharacter (hp scalar).
    // When those selectors change, BOTH TrackingWrapper and PlayerCharacter re-render.
    // When an unrelated field (boss HP) changes, NEITHER re-renders.
    // This mirrors PlayerCharacter's render schedule exactly.
    let renderCount = 0;

    function TrackingWrapper(props: Parameters<typeof PlayerCharacter>[0]) {
      // Mirror PlayerCharacter's selector subscriptions — re-renders on same state changes
      useGameState((s) => s.currentLobby?.playerCombatStates?.[props.playerId ?? '']?.hp ?? 100);
      useGameState((s) => s.currentLobby?.playerCombatStates?.[props.playerId ?? '']?.maxHp ?? 100);
      renderCount++;
      return <PlayerCharacter {...props} />;
    }

    const { container } = render(<TrackingWrapper {...baseProps} playerId="p1" />);
    const renderCountAfterMount = renderCount;

    // Trigger a setLobby that changes BOSS HP (unrelated to p1's combatState)
    act(() => {
      useGameState.setState((s: any) => ({
        currentLobby: {
          ...s.currentLobby,
          boss: { currentHealth: 900 },
        },
      }));
    });

    // PlayerCharacter should NOT re-render (p1's hp/maxHp unchanged)
    expect(renderCount).toBe(renderCountAfterMount);

    // Trigger a setLobby that changes p1's HP
    act(() => {
      useGameState.setState((s: any) => ({
        currentLobby: {
          ...s.currentLobby,
          playerCombatStates: { p1: { hp: 70, maxHp: 100 } },
        },
      }));
    });

    // PlayerCharacter SHOULD re-render (p1's hp changed)
    expect(renderCount).toBe(renderCountAfterMount + 1);

    // DOM confirms health bar reflects new hp (70% of 100)
    const healthBar = container.querySelector('.h-full.transition-all') as HTMLElement;
    expect(healthBar?.style.width).toBe('70%');
  });
});


describe('downed marker (UAT gap 2026-12-10)', () => {
  const props = {
    avatarClass: 'warrior' as const,
    playerName: 'Tester',
    position: { x: 100, y: 100 },
    onPositionChange: vi.fn(),
    onShoot: vi.fn(),
    isJumping: false,
    isDead: false,
    containerWidth: 800,
    containerHeight: 600,
    playerId: 'p1',
  };

  beforeEach(() => {
    useGameState.setState({
      currentLobby: { gamePhase: 'battle', playerCombatStates: { p1: { hp: 0, maxHp: 100 } } } as any,
    });
  });

  it('shows a labelled marker when isDowned', () => {
    const { getByTestId } = render(<PlayerCharacter {...props} isDowned />);
    const marker = getByTestId('downed-marker');
    expect(marker.getAttribute('aria-label')).toContain('Tester');
    expect(marker.getAttribute('aria-label')).toContain('is down');
  });

  it('shows no marker when not downed', () => {
    const { queryByTestId } = render(<PlayerCharacter {...props} />);
    expect(queryByTestId('downed-marker')).toBeNull();
    const again = render(<PlayerCharacter {...props} isDowned={false} />);
    expect(again.queryByTestId('downed-marker')).toBeNull();
  });
});

describe('capDamageNumbers', () => {
  it('keeps only the newest N events', async () => {
    const { capDamageNumbers } = await import('./PlayerCharacter');
    expect(capDamageNumbers([1, 2, 3, 4, 5], 2)).toEqual([4, 5]);
    expect(capDamageNumbers([1, 2], 8)).toEqual([1, 2]);
  });

  it('Low budget caps live numbers below High', async () => {
    const { QUALITY_BUDGETS } = await import('@/lib/settings/qualitySettings');
    expect(QUALITY_BUDGETS.low.maxDamageNumbers).toBeLessThan(QUALITY_BUDGETS.high.maxDamageNumbers);
  });
});

describe('PlayerCharacter debuffs (Phase 59)', () => {
  const props = {
    avatarClass: 'warrior' as const,
    playerName: 'Tester',
    position: { x: 100, y: 100 },
    onPositionChange: vi.fn(),
    onShoot: vi.fn(),
    isJumping: false,
    isDead: false,
    containerWidth: 800,
    containerHeight: 600,
    playerId: 'p1',
  };

  beforeEach(() => {
    vi.useFakeTimers();
    useGameState.setState({
      currentLobby: { gamePhase: 'battle', playerCombatStates: { p1: { hp: 100, maxHp: 100 } } } as any,
      debuffPopups: {},
      attackAnimations: [],
      pendingDamageEvents: [],
    } as any);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['silenced', 'SILENCED'],
    ['drained', 'DRAINED'],
  ] as const)('shows the %s popup once per event, over the player it hit', (type, text) => {
    const { queryByText, unmount } = render(<PlayerCharacter {...props} />);
    act(() => {
      useGameState.getState().showDebuffPopup('p2', { id: 'other', type });
    });
    expect(queryByText(text)).toBeNull();

    act(() => {
      useGameState.getState().showDebuffPopup('p1', { id: 'e1', type });
    });
    expect(queryByText(text)).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(queryByText(text)).toBeNull();

    // The entry stays in the store, so a remounted avatar must not replay it.
    unmount();
    const remounted = render(<PlayerCharacter {...props} />);
    expect(remounted.queryByText(text)).toBeNull();
  });

  it('does not flash your avatar for your own miss on the boss', () => {
    const { container } = render(<PlayerCharacter {...props} />);
    act(() => {
      useGameState.setState({
        attackAnimations: [{ id: 'm1', playerId: 'p1', damage: 0, timestamp: Date.now(), x: 0, y: 0, kind: 'boss_miss' }],
      } as any);
    });
    expect(container.querySelector('[data-damaged="false"]')).toBeTruthy();
  });
});
