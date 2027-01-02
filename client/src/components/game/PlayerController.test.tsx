/**
 * PlayerController tests — MAINT-11 (interval-once) + MAINT-14 (handleShootAtTarget / startCooldown)
 *
 * Strategy: render the full component with all heavy deps mocked so Vitest (happy-dom)
 * can run without WebGL / Socket.IO / audio infrastructure.
 */
import React from 'react';
import { render, act, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';

// ── Heavy dependency mocks ────────────────────────────────────────────────────

// Records every PlayerCharacter prop set; data-downed mirrors isDowned.
const characterRenders: any[] = [];
vi.mock('./PlayerCharacter', () => ({
  PlayerCharacter: (props: any) => {
    characterRenders.push(props);
    return <div data-testid="player-character" data-player-id={props.playerId} data-downed={String(!!props.isDowned)} />;
  },
}));

// Records every projectiles prop so tests can see what each ProjectileSystem draws.
const projectileRenders: any[][] = [];
vi.mock('./ProjectileSystem', () => ({
  ProjectileSystem: (props: { projectiles: any[] }) => {
    projectileRenders.push(props.projectiles);
    return <div data-testid="projectile-system" />;
  },
}));

const mockEmit = vi.fn();
// null by default; relay tests swap in a fake socket that records its handlers.
let mockSocket: any = null;
const socketHandlers = new Map<string, (...args: any[]) => void>();

vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: () => ({
    emit: mockEmit,
    socket: mockSocket,
  }),
}));

const mockPlayHit = vi.fn();
vi.mock('@/lib/stores/useAudio', () => ({
  useAudio: () => ({ playHit: mockPlayHit }),
}));

// Stable viewport mock — worldToScreen / screenToWorld are pure math
const MOCK_VIEWPORT = {
  worldWidth: 1920,
  worldHeight: 1080,
  viewportWidth: 1280,
  viewportHeight: 720,
  cameraX: 960,
  cameraY: 540,
  scale: 1,
  worldToScreen: (wx: number, wy: number) => ({ x: wx, y: wy }),
  screenToWorld: (sx: number, sy: number) => ({ x: sx, y: sy }),
  setCameraTarget: vi.fn(),
};

vi.mock('@/lib/hooks/useViewport', () => ({
  useViewport: () => MOCK_VIEWPORT,
  worldToPercent: (x: number, y: number, ww: number, wh: number) => ({
    x: Math.min(100, Math.max(0, (x / ww) * 100)),
    y: Math.min(100, Math.max(0, (y / wh) * 100)),
  }),
  percentToWorld: (px: number, py: number, ww: number, wh: number) => ({
    x: (px / 100) * ww,
    y: (py / 100) * wh,
  }),
}));

// ── Import after mocks ────────────────────────────────────────────────────────
import { PlayerController } from './PlayerController';

// ── Helpers ───────────────────────────────────────────────────────────────────

function setupBattleState() {
  useGameState.setState({
    currentPlayer: {
      id: 'p1',
      team: 'developers',
      avatar: 'warrior',
      name: 'Tester',
    } as any,
    currentLobby: {
      id: 'lobby1',
      gamePhase: 'battle',
      players: [{ id: 'p1', team: 'developers', avatar: 'warrior', name: 'Tester' }],
      playerPositions: { p1: { x: 50, y: 50 } },
      playerCombatStates: {},
    } as any,
    addAttackAnimation: vi.fn(),
  } as any);
}

function setupSpectatorBattleState() {
  useGameState.setState({
    currentPlayer: {
      id: 'p1',
      team: 'spectators',
      avatar: 'warrior',
      name: 'Spectator',
    } as any,
    currentLobby: {
      id: 'lobby1',
      gamePhase: 'battle',
      players: [
        { id: 'p1', team: 'spectators', avatar: 'warrior', name: 'Spectator' },
        { id: 'p2', team: 'developers', avatar: 'rogue', name: 'Target' },
      ],
      playerPositions: {
        p1: { x: 50, y: 50 },
        p2: { x: 200, y: 200 },
      },
      playerCombatStates: {},
    } as any,
    addAttackAnimation: vi.fn(),
  } as any);
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('MAINT-11: movement interval created exactly once per session', () => {
  beforeEach(() => {
    mockEmit.mockClear();
    setupBattleState();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('setInterval is NOT recreated when direction changes (turning mid-movement)', () => {
    // Context: `keys` legitimately recreates the interval when new keys are added (each
    // keydown creates a new Set reference). That is expected. What MUST NOT happen is
    // an additional interval recreation when only `currentDirection` changes (turning).
    //
    // Before MAINT-11: keys={ArrowLeft} → direction='left' → setCurrentDirection('left')
    //   → useEffect dep [currentDirection] fires → new interval created = 2 intervals total
    //   while holding one key.
    //
    // After MAINT-11: direction change reads currentDirectionRef.current inside movePlayer;
    //   currentDirection is NOT in the dep array → no additional interval recreation on turn.
    //
    // Test: hold ArrowLeft → release → hold ArrowRight. Count 16ms intervals.
    //   Before fix: each direction change triggers dep re-run → 3+ intervals.
    //   After fix: only keys changes trigger the dep → exactly 3 intervals (mount + left + right).

    vi.useFakeTimers();
    const setIntervalSpy = vi.spyOn(global, 'setInterval');

    const { unmount } = render(<PlayerController />);
    // mount creates the first interval
    act(() => { vi.advanceTimersByTime(32); }); // 2 ticks — direction='left' set internally

    const afterMount = setIntervalSpy.mock.calls.filter(c => c[1] === 16).length;

    // Press ArrowLeft — keys Set changes, interval recreates (expected)
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft', bubbles: true }));
    });
    act(() => { vi.advanceTimersByTime(32); }); // direction may change to 'left' internally

    // Press ArrowRight — keys changes again (expected recreation), but direction change alone
    // must NOT add another interval
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight', bubbles: true }));
    });
    act(() => { vi.advanceTimersByTime(32); });

    const movementIntervalCalls = setIntervalSpy.mock.calls.filter(c => c[1] === 16);

    // Expected: afterMount + 1 (ArrowLeft keys change) + 1 (ArrowRight keys change) = 3 max.
    // Before fix: additional intervals created for each setCurrentDirection call during
    //   the movement loop → much higher count (5+ observed).
    // After fix: only key-set changes drive recreation → count bounded by key events, not
    //   direction changes.
    expect(movementIntervalCalls.length).toBeLessThanOrEqual(afterMount + 2);

    unmount();
    setIntervalSpy.mockRestore();
  });

  it('movement still runs without throwing after currentDirection ref promotion', () => {
    vi.useFakeTimers();

    const { unmount } = render(<PlayerController />);

    // Hold left arrow — loop should fire repeatedly without crash
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft', bubbles: true }));
    });
    expect(() => {
      act(() => { vi.advanceTimersByTime(200); }); // 12+ movement ticks
    }).not.toThrow();

    unmount();
  });
});

describe('MAINT-14: handleShootAtTarget — keyboard Ctrl (Site 1, projectile mode)', () => {
  beforeEach(() => {
    mockEmit.mockClear();
    setupBattleState();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('ControlLeft keydown emits player_projectile with correct shape', () => {
    const { unmount } = render(<PlayerController />);

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ControlLeft', bubbles: true }));
    });

    // After MAINT-14: the Ctrl handler delegates to handleShootAtTarget with mode='projectile'
    // which must emit player_projectile
    expect(mockEmit).toHaveBeenCalledWith(
      'player_projectile',
      expect.objectContaining({
        startX: expect.any(Number),
        startY: expect.any(Number),
        targetX: expect.any(Number),
        targetY: expect.any(Number),
        emoji: expect.any(String),
      })
    );

    unmount();
  });

  it('ControlRight keydown also emits player_projectile (Site 1 handles both codes)', () => {
    const { unmount } = render(<PlayerController />);

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ControlRight', bubbles: true }));
    });

    expect(mockEmit).toHaveBeenCalledWith('player_projectile', expect.any(Object));

    unmount();
  });
});

// UAT phase 52 test 11: Ctrl with the game area focused used to run a second handler on
// the div that sent boss damage only (attack_boss), so other players never saw the shot fly.
describe('Ctrl with the game area focused', () => {
  beforeEach(() => {
    mockEmit.mockClear();
    setupBattleState();
  });

  it('relays one projectile (player_projectile) and sends no immediate attack_boss', () => {
    const { container, unmount } = render(<PlayerController />);
    const gameDiv = container.querySelector('[tabindex="0"]') as HTMLElement;
    expect(gameDiv).toBeTruthy();

    act(() => {
      // fireEvent bubbles, so the window listener sees it as it would in the browser
      fireEvent.keyDown(gameDiv, { code: 'ControlLeft' });
    });

    const names = mockEmit.mock.calls.map((c: any) => c[0]);
    expect(names.filter((n: string) => n === 'player_projectile')).toHaveLength(1);
    expect(names).not.toContain('attack_boss');

    unmount();
  });

  it('works the same for a spectator', () => {
    setupSpectatorBattleState();
    const { container, unmount } = render(<PlayerController />);
    const gameDiv = container.querySelector('[tabindex="0"]') as HTMLElement;

    act(() => {
      fireEvent.keyDown(gameDiv, { code: 'ControlLeft' });
    });

    const names = mockEmit.mock.calls.map((c: any) => c[0]);
    expect(names.filter((n: string) => n === 'player_projectile')).toHaveLength(1);
    expect(names).not.toContain('attack_player');

    unmount();
  });
});

// The held-Ctrl guard was state read from a listener that never re-registered for it, so
// it went stale: held keys fired repeatedly, or a stale "held" swallowed later presses.
describe('Ctrl fires once per press', () => {
  beforeEach(() => {
    mockEmit.mockClear();
    setupBattleState();
  });

  it('a held key (auto-repeat keydowns) fires once; the next press fires again', () => {
    const { unmount } = render(<PlayerController />);
    const press = (type: 'keydown' | 'keyup') =>
      act(() => { window.dispatchEvent(new KeyboardEvent(type, { code: 'ControlLeft', bubbles: true })); });
    const shots = () => mockEmit.mock.calls.filter((c: any) => c[0] === 'player_projectile').length;

    press('keydown');
    press('keydown');
    press('keydown');
    expect(shots()).toBe(1);

    press('keyup');
    press('keydown');
    expect(shots()).toBe(2);

    unmount();
  });
});

// UAT phase 52 test 11: a relayed shot started mid-air when the shooter's window had a
// different shape, because the relayed start went through the shooter's world mapping
// while avatars are drawn in screen space. It now starts at the shooter's drawn avatar.
describe('Other players\' shots', () => {
  beforeEach(() => {
    mockEmit.mockClear();
    socketHandlers.clear();
    projectileRenders.length = 0;
    mockSocket = {
      on: (ev: string, fn: (...args: any[]) => void) => { socketHandlers.set(ev, fn); },
      off: vi.fn(),
    };
    useGameState.setState({
      currentPlayer: { id: 'p1', team: 'developers', avatar: 'warrior', name: 'Mira' } as any,
      currentLobby: {
        id: 'lobby1',
        gamePhase: 'battle',
        players: [
          { id: 'p1', team: 'developers', avatar: 'warrior', name: 'Mira' },
          { id: 'p2', team: 'qa', avatar: 'cleric', name: 'Preston' },
        ],
        playerPositions: { p1: { x: 50, y: 50 } },
        playerCombatStates: {},
      } as any,
      addAttackAnimation: vi.fn(),
    } as any);
  });

  afterEach(() => {
    mockSocket = null;
  });

  const relayed = (id: string) => {
    for (let i = projectileRenders.length - 1; i >= 0; i--) {
      const hit = projectileRenders[i].find((p: any) => p.id === id);
      if (hit) return hit;
    }
    return undefined;
  };

  it('start at the shooter\'s avatar as drawn here, not at the relayed start', () => {
    const { unmount } = render(<PlayerController />);

    // Preston at 25%/50% → world (480, 540) → screen (480, 540) with the identity mock
    act(() => { socketHandlers.get('players_pos')!({ positions: { p2: { x: 25, y: 50 } } }); });
    act(() => {
      socketHandlers.get('player_projectile_fired')!({
        playerId: 'p2', playerName: 'Preston', projectileId: 'relay-1', emoji: '💫',
        startX: 50, startY: 100, // clamped, off-world start: what a tall window relays
        targetX: 50, targetY: 40,
      });
    });

    // Drawn box for (480, 540) in a 1280x720 container: left 480, top 116 → centre (512, 148)
    expect(relayed('relay-1')).toMatchObject({ startX: 512, startY: 148, targetX: 960, targetY: 432 });

    unmount();
  });

  it('fall back to the relayed start when the shooter\'s position is unknown', () => {
    const { unmount } = render(<PlayerController />);

    act(() => {
      socketHandlers.get('player_projectile_fired')!({
        playerId: 'p2', playerName: 'Preston', projectileId: 'relay-2', emoji: '💫',
        startX: 50, startY: 100, targetX: 50, targetY: 40,
      });
    });

    expect(relayed('relay-2')).toMatchObject({ startX: 960, startY: 1080, targetX: 960, targetY: 432 });

    unmount();
  });

  it('a boss ring aimed at my place lands on me, y counted from the bottom', () => {
    const { unmount } = render(<PlayerController />);
    act(() => {
      socketHandlers.get('boss_ring_attack')!({
        projectiles: [{ id: 'ring-1', startX: 50, startY: 40, targetX: 31, targetY: 18, emoji: '💥' }],
      });
    });

    const shot = relayed('ring-1');
    expect(shot.startY).toBeCloseTo(0.4 * 1080);
    expect(shot.targetX).toBeCloseTo(595.2 + 32);
    expect(shot.targetY).toBeCloseTo(720 - 194.4 - 32);
    unmount();
  });

  it('aimed at me land on my avatar as drawn here', () => {
    const { unmount } = render(<PlayerController />);

    act(() => { socketHandlers.get('players_pos')!({ positions: { p2: { x: 25, y: 50 } } }); });
    act(() => {
      socketHandlers.get('player_projectile_fired')!({
        playerId: 'p2', playerName: 'Preston', projectileId: 'relay-3', emoji: '💫',
        startX: 25, startY: 50, targetX: 10, targetY: 10, targetPlayerId: 'p1',
      });
    });

    // My place in the line is 31% / 18% of the world, at scale 1 here: (595.2, 194.4)
    const shot = relayed('relay-3');
    expect(shot.targetX).toBeCloseTo(595.2 + 32);
    expect(shot.targetY).toBeCloseTo(720 - 194.4 - 32);

    unmount();
  });
});

describe('MAINT-14: startCooldown — countdown behavior', () => {
  beforeEach(() => {
    mockEmit.mockClear();
    setupBattleState();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('Q key starts a 100ms countdown interval (startCooldown)', () => {
    vi.useFakeTimers();
    const setIntervalSpy = vi.spyOn(global, 'setInterval');

    const { unmount } = render(<PlayerController />);

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', bubbles: true }));
    });

    // startCooldown must register a 100ms setInterval
    const cooldownCalls = setIntervalSpy.mock.calls.filter((call) => call[1] === 100);
    expect(cooldownCalls.length).toBeGreaterThanOrEqual(1);

    // Advance 5100ms — ticker should clear itself at prev <= 100
    act(() => { vi.advanceTimersByTime(5100); });

    unmount();
    setIntervalSpy.mockRestore();
  });

  it('startCooldown sets initial cooldown to 5000 (setSpecialAttackCooldown(5000) called)', () => {
    vi.useFakeTimers();
    // We can't spy on setSpecialAttackCooldown directly, but we can verify the UI
    // renders the cooldown bar after Q press, which only renders when cooldown > 0.
    const { container, unmount } = render(<PlayerController />);

    // Before Q: no cooldown UI
    expect(container.querySelector('.border-purple-500')).toBeNull();

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', bubbles: true }));
    });

    // After Q: cooldown UI appears (cooldown > 0)
    expect(container.querySelector('.border-purple-500')).toBeTruthy();

    unmount();
    vi.useRealTimers();
  });
});

// A timer that outlives the component fires after the test environment is gone and throws
// "window is not defined", which failed CI with every test passing.
describe('your place in the start line', () => {
  beforeEach(() => {
    mockEmit.mockClear();
    setupSpectatorBattleState();
  });

  const sent = () => mockEmit.mock.calls.filter((c: any) => c[0] === 'player_pos').map((c: any) => c[1]);

  it('is shared once when the battle starts, and nothing else is', () => {
    const { unmount } = render(<PlayerController />);
    expect(sent()).toEqual([{ x: 31, y: 18 }]);
    unmount();
  });

  it('stays yours when someone before you leaves mid-battle', () => {
    act(() => { useGameState.setState(s => ({ currentPlayer: { ...s.currentPlayer!, id: 'p2' } })); });
    const { unmount } = render(<PlayerController />);
    expect(sent()).toEqual([{ x: 25, y: 18 }]);

    act(() => {
      useGameState.setState(s => ({
        currentLobby: { ...s.currentLobby!, players: s.currentLobby!.players.filter(p => p.id !== 'p1') },
      }));
    });

    expect(sent()).toHaveLength(1);
    unmount();
  });
});

describe('timers stop on unmount', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockEmit.mockClear();
    setupBattleState();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const landings = () =>
    mockEmit.mock.calls.filter((c: any) => c[0] === 'player_jump' && c[1].isJumping === false).length;

  it('special attack cooldown', () => {
    const { container, unmount } = render(<PlayerController />);
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', bubbles: true }));
    });
    act(() => { vi.advanceTimersByTime(1000); });
    // The cooldown must really be running, or the check below proves nothing.
    expect(container.querySelector('.border-purple-500')).toBeTruthy();

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });

  it('special attack cooldown still lasts 5 seconds', () => {
    const { container, unmount } = render(<PlayerController />);
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', bubbles: true }));
    });
    act(() => { vi.advanceTimersByTime(4900); });
    expect(container.querySelector('.border-purple-500')).toBeTruthy();
    act(() => { vi.advanceTimersByTime(100); });
    expect(container.querySelector('.border-purple-500')).toBeNull();
    unmount();
  });

  it.each(['window', 'game area'])('jump started from the %s, and the landing is still sent once', (from) => {
    const { container, unmount } = render(<PlayerController />);
    const target = from === 'window' ? window : container.querySelector('[tabindex="0"]')!;
    act(() => { fireEvent.keyDown(target, { code: 'Space' }); });
    expect(mockEmit).toHaveBeenCalledWith('player_jump', { isJumping: true });
    expect(landings()).toBe(0);

    unmount();

    expect(vi.getTimerCount()).toBe(0);
    expect(landings()).toBe(1);
  });

  it('a jump that has already landed sends nothing more on unmount', () => {
    const { unmount } = render(<PlayerController />);
    act(() => { fireEvent.keyDown(window, { code: 'Space' }); });
    act(() => { vi.advanceTimersByTime(600); });
    expect(landings()).toBe(1);
    unmount();
    expect(landings()).toBe(1);
  });
});

describe('MAINT-11 perf guardrail: render-count not increased by unsubscribed (boss) field', () => {
  beforeEach(() => {
    mockEmit.mockClear();
    useGameState.setState({
      currentPlayer: {
        id: 'p1',
        team: 'developers',
        avatar: 'warrior',
        name: 'Tester',
      } as any,
      currentLobby: {
        id: 'lobby1',
        gamePhase: 'battle',
        players: [{ id: 'p1', team: 'developers', avatar: 'warrior', name: 'Tester' }],
        playerPositions: { p1: { x: 50, y: 50 } },
        playerCombatStates: { p1: { hp: 100, maxHp: 100 } },
        boss: { currentHealth: 1000, maxHealth: 1000 },
      } as any,
      addAttackAnimation: vi.fn(),
    } as any);
  });

  it('does NOT re-render when boss.currentHealth changes (boss excluded from useShallow selector)', () => {
    // TrackingWrapper mirrors Phase-49 useShallow selectors for PlayerController.
    // boss is intentionally excluded — boss-HP updates must not re-render PlayerController.
    let renderCount = 0;

    // Import useShallow synchronously (it's a stable utility, always available)
    const { useShallow } = require('zustand/react/shallow') as typeof import('zustand/react/shallow');

    function TrackingWrapper() {
      // Mirror same selectors as PlayerController (Phase 49 MAINT-06)
      useGameState(
        useShallow((s: any) =>
          s.currentPlayer
            ? {
                id: s.currentPlayer.id,
                team: s.currentPlayer.team,
                avatar: s.currentPlayer.avatar,
                name: s.currentPlayer.name,
              }
            : null
        )
      );
      useGameState(
        useShallow((s: any) =>
          s.currentLobby
            ? {
                id: s.currentLobby.id,
                gamePhase: s.currentLobby.gamePhase,
                players: s.currentLobby.players,
                playerPositions: s.currentLobby.playerPositions,
                playerCombatStates: s.currentLobby.playerCombatStates,
              }
            : null
        )
      );
      renderCount++;
      return <PlayerController />;
    }

    render(<TrackingWrapper />);
    const renderCountAfterMount = renderCount;

    // Mutate boss.currentHealth — excluded from useShallow selector in Phase 49
    act(() => {
      useGameState.setState((s: any) => ({
        currentLobby: {
          ...s.currentLobby,
          boss: { currentHealth: 900, maxHealth: 1000 },
        },
      }));
    });

    // PlayerController (React.memo + useShallow) must NOT re-render
    expect(renderCount).toBe(renderCountAfterMount);

    // Sanity-check: mutating a subscribed field (gamePhase) DOES cause re-render
    act(() => {
      useGameState.setState((s: any) => ({
        currentLobby: {
          ...s.currentLobby,
          gamePhase: 'scoring',
        },
      }));
    });

    expect(renderCount).toBeGreaterThan(renderCountAfterMount);
  });
});

describe('UAT bug #2: Tab opens the controls', () => {
  beforeEach(() => {
    setupBattleState();
  });

  it('toggles the controls modal on Tab', () => {
    const { queryByText, unmount } = render(<PlayerController />);
    const pressTab = () =>
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Tab', key: 'Tab', bubbles: true }));
      });

    expect(queryByText(/Debug Info & Controls/)).toBeNull();
    pressTab();
    expect(queryByText(/Debug Info & Controls/)).not.toBeNull();
    pressTab();
    expect(queryByText(/Debug Info & Controls/)).toBeNull();

    unmount();
  });

  // 60 UI-SPEC: the item cells are reachable by Tab, so some Tab presses have to move focus.
  const pressTab = (target: EventTarget, init: { shiftKey?: boolean } = {}) => {
    const event = new KeyboardEvent('keydown', { code: 'Tab', key: 'Tab', bubbles: true, cancelable: true, ...init });
    act(() => {
      target.dispatchEvent(event);
    });
    return event;
  };
  const focusArrives = (target: HTMLElement) =>
    act(() => {
      target.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });

  it('moves focus on Shift+Tab, and on Tab from the control that lands on', () => {
    const { queryByText, unmount } = render(<PlayerController />);
    const button = document.body.appendChild(document.createElement('button'));

    expect(pressTab(window, { shiftKey: true }).defaultPrevented).toBe(false);
    focusArrives(button);
    expect(pressTab(button).defaultPrevented).toBe(false);
    expect(queryByText(/Debug Info & Controls/)).toBeNull();

    button.remove();
    unmount();
  });

  it('leaves Space to a button reached by Tab, and jumps from one that was only clicked', () => {
    const { unmount } = render(<PlayerController />);
    const button = document.body.appendChild(document.createElement('button'));
    const pressSpace = () => {
      const event = new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true });
      act(() => { button.dispatchEvent(event); });
      return event;
    };
    const jumps = () => mockEmit.mock.calls.filter(([name]) => name === 'player_jump').length;
    mockEmit.mockClear();

    pressTab(window, { shiftKey: true });
    focusArrives(button);
    expect(pressSpace().defaultPrevented).toBe(false);
    expect(jumps()).toBe(0);

    focusArrives(document.body); // focus leaves, then a click brings it back
    focusArrives(button);
    expect(pressSpace().defaultPrevented).toBe(true);
    expect(jumps()).toBe(1);
    // In the air a second Space must not press the button either.
    expect(pressSpace().defaultPrevented).toBe(true);
    expect(jumps()).toBe(1);

    button.remove();
    unmount();
  });

  it('remembers the control reached by Tab when your player is updated', () => {
    const { queryByText, unmount } = render(<PlayerController />);
    const button = document.body.appendChild(document.createElement('button'));
    pressTab(window, { shiftKey: true });
    focusArrives(button);

    act(() => useGameState.setState((s) => ({ currentPlayer: { ...s.currentPlayer! } })));
    expect(pressTab(button).defaultPrevented).toBe(false);
    expect(queryByText(/Debug Info & Controls/)).toBeNull();

    button.remove();
    unmount();
  });

  it('carries on from the neighbour when that control goes away', () => {
    const { unmount } = render(<PlayerController />);
    const [used, next] = [0, 1].map(() => document.body.appendChild(document.createElement('button')));
    pressTab(window, { shiftKey: true });
    focusArrives(used);
    used.remove();
    focusArrives(next);
    expect(pressTab(next).defaultPrevented).toBe(false);

    next.remove();
    unmount();
  });

  it('still opens the controls on Tab after a button was only clicked', () => {
    const { queryByText, unmount } = render(<PlayerController />);
    const button = document.body.appendChild(document.createElement('button'));
    focusArrives(button);

    pressTab(button);

    expect(queryByText(/Debug Info & Controls/)).not.toBeNull();

    button.remove();
    unmount();
  });
});

// UAT bug #9: the nearest-player checks measured lobby.playerPositions (world percentages)
// against playerPosition (screen pixels), so a downed teammate was never "near" and a
// spectator's shot flew at the raw percentage. They now compare drawn avatars on this screen.
describe('Q and spectator targeting find players where they are drawn', () => {
  // Battle start puts me at 31% / 18% of the world; the next place in the line is beside me.
  const BESIDE_ME = { x: 37, y: 18 };
  const FAR_AWAY = { x: 90, y: 80 };

  function setup(me: { team: string; avatar: string }, p2: { downed?: boolean; lobbyPos?: { x: number; y: number } } = {}) {
    useGameState.setState({
      currentPlayer: { id: 'p1', team: me.team, avatar: me.avatar, name: 'Mira' } as any,
      currentLobby: {
        id: 'lobby1',
        gamePhase: 'battle',
        players: [
          { id: 'p1', team: me.team, avatar: me.avatar, name: 'Mira' },
          { id: 'p2', team: 'qa', avatar: 'cleric', name: 'Preston' },
        ],
        playerPositions: p2.lobbyPos ? { p2: p2.lobbyPos } : {},
        playerCombatStates: p2.downed ? { p2: { hp: 0, maxHp: 100, isDowned: true } } : {},
      } as any,
      addAttackAnimation: vi.fn(),
    } as any);
  }

  const emitted = (name: string) => mockEmit.mock.calls.filter((c: any) => c[0] === name);
  const pressQ = () => act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', bubbles: true }));
  });

  beforeEach(() => {
    mockEmit.mockClear();
    socketHandlers.clear();
    projectileRenders.length = 0;
    mockSocket = {
      on: (ev: string, fn: (...args: any[]) => void) => { socketHandlers.set(ev, fn); },
      off: vi.fn(),
    };
  });

  afterEach(() => {
    mockSocket = null;
  });

  it.each([
    [undefined, 'A healer can revive you: Bard, Paladin or Cleric. So can a Revive Token.'],
    ['p2', 'A healer can revive you: Bard, Paladin or Cleric'],
  ])('tells me who can revive me when I am down (revived by %s before)', (revivedBy, sentence) => {
    setup({ team: 'developers', avatar: 'wizard' });
    useGameState.setState(state => ({
      currentLobby: {
        ...state.currentLobby!,
        playerCombatStates: { p1: { hp: 0, maxHp: 100, isDowned: true, revivedBy } },
      } as any,
    }));
    const { getByTestId, unmount } = render(<PlayerController />);
    expect(getByTestId('downed-cue').textContent).toBe(sentence);
    unmount();
  });

  it('Q tries to revive a downed teammate standing beside me', () => {
    setup({ team: 'developers', avatar: 'paladin' }, { downed: true });
    const { unmount } = render(<PlayerController />);
    act(() => { socketHandlers.get('players_pos')!({ positions: { p2: BESIDE_ME } }); });

    pressQ();

    expect(emitted('revive_start')).toEqual([['revive_start', { targetId: 'p2' }]]);
    expect(emitted('attack_boss')).toHaveLength(0);
    unmount();
  });

  it.each(['warrior', 'rogue'])('a %s\'s Q beside a downed teammate fires the special attack, not a revive', (avatar) => {
    setup({ team: 'developers', avatar }, { downed: true });
    const { unmount } = render(<PlayerController />);
    act(() => { socketHandlers.get('players_pos')!({ positions: { p2: BESIDE_ME } }); });

    pressQ();

    expect(emitted('revive_start')).toHaveLength(0);
    expect(emitted('attack_boss')).toHaveLength(1);
    unmount();
  });

  it('a Cleric\'s Q beside a downed teammate heals the party, not a revive', () => {
    setup({ team: 'developers', avatar: 'cleric' }, { downed: true });
    const { unmount } = render(<PlayerController />);
    act(() => { socketHandlers.get('players_pos')!({ positions: { p2: BESIDE_ME } }); });

    pressQ();

    expect(emitted('heal_party')).toHaveLength(1);
    expect(emitted('revive_start')).toHaveLength(0);
    unmount();
  });

  it('Q attacks the boss when the downed teammate is far away', () => {
    setup({ team: 'developers', avatar: 'paladin' }, { downed: true });
    const { unmount } = render(<PlayerController />);
    act(() => { socketHandlers.get('players_pos')!({ positions: { p2: FAR_AWAY } }); });

    pressQ();

    expect(emitted('revive_start')).toHaveLength(0);
    expect(emitted('attack_boss')).toHaveLength(1);
    unmount();
  });

  it('falls back to the lobby position, converted to the screen, before any movement update', () => {
    setup({ team: 'developers', avatar: 'paladin' }, { downed: true, lobbyPos: BESIDE_ME });
    const { unmount } = render(<PlayerController />);

    pressQ();

    expect(emitted('revive_start')).toEqual([['revive_start', { targetId: 'p2' }]]);
    unmount();
  });

  it('a spectator\'s shot flies at the nearest player\'s drawn avatar', () => {
    setup({ team: 'spectators', avatar: 'warrior' });
    const { unmount } = render(<PlayerController />);
    // Preston at 25% / 50% → screen (480, 540) → drawn centre (512, 148)
    act(() => { socketHandlers.get('players_pos')!({ positions: { p2: { x: 25, y: 50 } } }); });

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ControlLeft', bubbles: true }));
    });

    const drawn = projectileRenders.flat();
    expect(drawn.some((p: any) => p.targetX === 512 && p.targetY === 148)).toBe(true);
    unmount();
  });
});


describe('downed state is shown (UAT gap 2026-12-10)', () => {
  function setupDowned(p1Downed: boolean, p2Downed: boolean) {
    useGameState.setState({
      currentPlayer: { id: 'p1', team: 'developers', avatar: 'warrior', name: 'Mira' } as any,
      currentLobby: {
        id: 'lobby1',
        gamePhase: 'battle',
        players: [
          { id: 'p1', team: 'developers', avatar: 'warrior', name: 'Mira' },
          { id: 'p2', team: 'qa', avatar: 'cleric', name: 'Preston' },
        ],
        playerPositions: {},
        playerCombatStates: {
          p1: { hp: p1Downed ? 0 : 100, maxHp: 100, isDowned: p1Downed, reviveEndsAt: Date.now() + 10000 },
          p2: { hp: p2Downed ? 0 : 100, maxHp: 100, isDowned: p2Downed },
        },
      } as any,
      addAttackAnimation: vi.fn(),
    } as any);
  }

  beforeEach(() => {
    mockEmit.mockClear();
    socketHandlers.clear();
    characterRenders.length = 0;
    mockSocket = {
      on: (ev: string, fn: (...args: any[]) => void) => { socketHandlers.set(ev, fn); },
      off: vi.fn(),
    };
  });

  afterEach(() => {
    mockSocket = null;
  });

  it('renders the overlay for a downed local player and not otherwise', () => {
    setupDowned(true, false);
    const first = render(<PlayerController />);
    expect(first.queryByTestId('downed-overlay')).not.toBeNull();
    first.unmount();

    setupDowned(false, false);
    const second = render(<PlayerController />);
    expect(second.queryByTestId('downed-overlay')).toBeNull();
    second.unmount();
  });

  it('passes isDowned to the local and the remote PlayerCharacter', () => {
    setupDowned(true, true);
    const { container, unmount } = render(<PlayerController />);
    act(() => { socketHandlers.get('players_pos')!({ positions: { p2: { x: 50, y: 50 } } }); });

    const local = container.querySelector('[data-player-id="p1"]');
    const remote = container.querySelector('[data-player-id="p2"]');
    expect(local?.getAttribute('data-downed')).toBe('true');
    expect(remote?.getAttribute('data-downed')).toBe('true');
    unmount();
  });
});

describe('silence blocks only the Cleric\'s heal (Phase 59 D-08)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockEmit.mockClear();
    mockPlayHit.mockClear();
    setupBattleState();
    useGameState.setState({ activeEffects: {} });
  });

  afterEach(() => {
    useGameState.setState({ activeEffects: {} });
    vi.useRealTimers();
  });

  function setAvatar(avatar: string) {
    useGameState.setState((s: any) => ({ currentPlayer: { ...s.currentPlayer, avatar } }));
  }

  function silence(ms = 5000) {
    act(() => {
      useGameState.getState().applyEffect('p1', { effectType: 'silenced', value: 0, durationMs: ms, remainingMs: ms });
    });
  }

  function pressQ() {
    act(() => {
      fireEvent.keyDown(window, { code: 'KeyQ' });
    });
    act(() => {
      fireEvent.keyUp(window, { code: 'KeyQ' });
    });
  }

  function downedTeammateBeside() {
    useGameState.setState((s: any) => ({
      currentLobby: {
        ...s.currentLobby,
        players: [...s.currentLobby.players, { id: 'p2', team: 'developers', avatar: 'rogue', name: 'Down' }],
        // Where the local avatar is placed on entering battle.
        playerPositions: { ...s.currentLobby.playerPositions, p2: { x: 37, y: 18 } },
        playerCombatStates: { p2: { hp: 0, maxHp: 100, isDowned: true } },
      },
    }));
  }

  it('a silenced Cleric\'s Q does nothing and starts no cooldown', () => {
    setAvatar('cleric');
    const { queryByText } = render(<PlayerController />);
    expect(queryByText('Special Attack Ready')).not.toBeNull();
    silence();

    pressQ();

    expect(mockEmit).not.toHaveBeenCalledWith('heal_party');
    expect(mockPlayHit).not.toHaveBeenCalled();
    expect(queryByText('SPECIAL ATTACK')).toBeNull();
    expect(queryByText('Special Attack Ready')).toBeNull();
    expect(queryByText('Silenced 5s')).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(queryByText('Silenced 3s')).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(queryByText('Special Attack Ready')).not.toBeNull();
    pressQ();
    expect(mockEmit).toHaveBeenCalledWith('heal_party');
    expect(mockPlayHit).toHaveBeenCalledTimes(1);
    expect(queryByText('SPECIAL ATTACK')).not.toBeNull();
  });

  it('a silenced warrior\'s Q still attacks, and the hint is unchanged', () => {
    const { queryByText } = render(<PlayerController />);
    silence();
    expect(queryByText('Special Attack Ready')).not.toBeNull();
    pressQ();
    expect(mockEmit).toHaveBeenCalledWith('attack_boss', { damage: 32 });
  });

  it.each(['bard', 'paladin'])('a silenced %s can still revive with Q', (avatar) => {
    setAvatar(avatar);
    downedTeammateBeside();
    render(<PlayerController />);
    silence();
    pressQ();
    expect(mockEmit).toHaveBeenCalledWith('revive_start', { targetId: 'p2' });
  });
});
