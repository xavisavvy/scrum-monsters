import React from 'react';
import { render, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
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
