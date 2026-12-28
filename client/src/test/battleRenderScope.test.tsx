/**
 * Render-scope proof for 55.1-PERF-TRACE.md F1/F2/F4/F5/F6.
 *
 * A battle store update (boss HP, attack animations) must re-render only the
 * components that read the changed slice, not the whole battle tree from
 * GamePage down.
 *
 * Timing: the measurements below are synchronous on purpose. GamePage loads
 * BattleScreen with React.lazy, and two things made the first test slow and
 * flaky under a loaded full-suite run:
 *   - the lazy import pulled BattleScreen's module graph in during the test
 *     body, against the per-test timeout;
 *   - the lazy content was revealed outside act(), so React 19 held it behind
 *     its 300 ms Suspense fallback throttle and committed it with passive
 *     effects (store subscriptions) still pending, which could land after the
 *     update under test.
 * BattleScreen is now imported statically (module load happens at collection),
 * and the lazy is resolved once in beforeAll inside act(). After that every
 * mount() commits the whole battle tree and flushes its effects synchronously.
 */
import { Profiler, type ComponentType } from 'react';
import { render, screen, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import GamePage from '@/pages/GamePage';
// Loaded at collection, not by GamePage's lazy() mid-test. vi.mock is hoisted,
// so BattleScreen still gets the mocked children below.
import '@/components/game/BattleScreen';

const counts = vi.hoisted(() => ({ page: 0, score: 0, hud: 0, boss: 0 }));
const net = vi.hoisted(() => ({ socket: null as any }));
const avatarRenders = vi.hoisted(() => ({} as Record<string, number>));
const device = vi.hoisted(() => ({ phone: false }));
/** The phone battle's own counters: React commits inside each part. */
const phoneRenders = vi.hoisted(() => ({} as Record<string, number>));

vi.mock('@/lib/stores/useWebSocket', () => {
  const api = {
    get socket() {
      return net.socket;
    },
    emit: vi.fn(),
    reconnectToLobby: vi.fn(),
    getReconnectToken: () => null,
    clearReconnectionState: vi.fn(),
  };
  const useWebSocket: any = (selector?: (s: typeof api) => unknown) => (selector ? selector(api) : api);
  useWebSocket.getState = () => ({ ...api, lastLobbySnapshot: null });
  return { useWebSocket };
});
vi.mock('@/components/tutorial/TutorialOverlay', () => ({ TutorialOverlay: () => null }));
vi.mock('@/components/ui/YoutubeAudioPlayer', () => ({ YoutubeAudioPlayer: () => null }));
vi.mock('@/lib/settings/QualityRuntime', () => ({ QualityRuntime: () => null }));
vi.mock('@/components/seo/PageMeta', () => ({
  // Rendered by GamePage itself, so this counts GamePage renders.
  PageMeta: () => {
    counts.page++;
    return null;
  },
}));
vi.mock('@/components/ui/retro-card', () => ({
  // ScoreSubmission renders this card on every one of its renders.
  RetroCard: ({ title, children }: { title?: string; children?: unknown }) => {
    if (title === 'Current Objective') counts.score++;
    return <div>{children as never}</div>;
  },
}));
vi.mock('@/components/game/XPBar', () => ({
  // PlayerHUD renders this on every one of its renders outside the lobby.
  XPBar: () => {
    counts.hud++;
    return null;
  },
}));
vi.mock('@/components/game/BossDisplay', () => ({
  BossDisplay: ({ boss }: { boss: { currentHealth: number } }) => {
    counts.boss++;
    return <div data-testid="boss-hp">{boss.currentHealth}</div>;
  },
}));
vi.mock('@/components/game/PlayerController', () => ({ PlayerController: () => null }));
vi.mock('@/components/game/PlayerCharacter', async importOriginal => {
  const { memo } = await import('react');
  return {
    // The phone's hero places use it.
    capDamageNumbers: (await importOriginal<typeof import('@/components/game/PlayerCharacter')>()).capDamageNumbers,
    PlayerCharacter: memo(function PlayerCharacter(props: { playerId: string }) {
      avatarRenders[props.playerId] = (avatarRenders[props.playerId] ?? 0) + 1;
      return null;
    }),
  };
});
vi.mock('@/components/game/ProjectileSystem', () => ({ ProjectileSystem: () => null }));
vi.mock('@/components/game/MobileControls', async importOriginal => ({
  ...(await importOriginal<object>()),
  MobileControls: () => <div data-testid="mobile-controls" />,
}));
vi.mock('@/hooks/use-is-mobile', () => ({ useIsMobile: () => device.phone }));
// The phone parts are the real ones, each inside a Profiler. The memo keeps a
// wrapper from counting a render of the battle around it.
vi.mock('@/components/game/phone/PhoneBossArea', async importOriginal => {
  const { counted } = await import('./countedRender');
  const real = await importOriginal<typeof import('@/components/game/phone/PhoneBossArea')>();
  return { PhoneBossArea: counted(phoneRenders, real.PhoneBossArea, () => 'boss') };
});
vi.mock('@/components/game/phone/PhoneBar', async importOriginal => {
  const { counted } = await import('./countedRender');
  const real = await importOriginal<typeof import('@/components/game/phone/PhoneBar')>();
  return { PhoneBar: counted(phoneRenders, real.PhoneBar, () => 'bar') };
});
vi.mock('@/components/game/phone/VotePanel', async importOriginal => {
  const { counted } = await import('./countedRender');
  const real = await importOriginal<typeof import('@/components/game/phone/VotePanel')>();
  return { VotePanel: counted(phoneRenders, real.VotePanel, () => 'panel') };
});
vi.mock('@/components/game/phone/HeroPlace', async importOriginal => {
  const { counted } = await import('./countedRender');
  const real = await importOriginal<typeof import('@/components/game/phone/HeroPlace')>();
  return { HeroPlace: counted(phoneRenders, real.HeroPlace, props => `place ${props.playerId}`) };
});
vi.mock('@/components/game/Discussion', () => ({ Discussion: () => null }));
vi.mock('@/components/game/EmoteModal', () => ({ EmoteModal: () => null }));
vi.mock('@/components/game/TeamCompetitionModal', () => ({ TeamCompetitionModal: () => null }));
vi.mock('@/components/game/FloatingXPManager', () => ({ FloatingXPManager: () => null }));
vi.mock('@/components/game/LevelUpCelebration', () => ({ LevelUpCelebration: () => null }));
vi.mock('@/components/game/AbilityBar', async importOriginal => ({
  ...(await importOriginal<object>()),
  AbilityBar: () => null,
}));
vi.mock('@/components/game/combat/ItemBar', () => ({ ItemBar: () => null }));
vi.mock('@/components/game/CountdownOverlay', () => ({ CountdownOverlay: () => null }));
vi.mock('@/components/game/ComboNotification', () => ({ ComboNotification: () => null }));
vi.mock('@/components/game/AbandonQuestModal', () => ({ AbandonQuestModal: () => null }));
vi.mock('@/components/tutorial/HelpMenu', () => ({ HelpMenu: () => null }));
vi.mock('@/components/ui/MusicControls', () => ({ MusicControls: () => null }));
vi.mock('@/lib/stores/useAbilities', async importOriginal => ({
  ...(await importOriginal<object>()),
  useAbilitySync: () => {},
}));

const me = {
  id: 'p1',
  name: 'Me',
  avatar: 'wizard',
  team: 'developers',
  isHost: true,
  hasSelectedAvatar: true,
  hasSubmittedScore: false,
};

function seed() {
  useGameState.setState({
    currentPlayer: me as any,
    currentBoss: null,
    attackAnimations: [],
    currentLobby: {
      id: 'ABC123',
      name: 'Lobby',
      gamePhase: 'battle',
      tickets: [{ id: 't1', title: 'T', description: 'D' }],
      completedTickets: [],
      currentTicket: { id: 't1', title: 'Ticket', description: 'Desc' },
      players: [me],
      boss: { id: 'b', name: 'Boss', sprite: 'x', currentHealth: 100, maxHealth: 100, defeated: false },
      playerCombatStates: {},
    } as any,
  });
}

function mount() {
  return render(
    <MemoryRouter initialEntries={['/game/ABC123']}>
      <Routes>
        <Route path="/game/:lobbyId" element={<GamePage />} />
      </Routes>
    </MemoryRouter>,
  );
}

/**
 * Mounts the battle screen synchronously. render() runs inside act(), so with
 * the lazy already resolved the tree commits and its effects flush before this
 * returns. Throws if the boss view is not there, rather than waiting for it.
 */
function mountBattle() {
  const view = mount();
  view.getByTestId('boss-hp');
  return view;
}

describe('battle render scope (perf trace F1/F2)', () => {
  // Resolve GamePage's lazy(BattleScreen) once. Inside act() React skips the
  // Suspense fallback throttle; the module is already loaded, so this normally
  // settles within the act. The findBy is only a fallback for a slow
  // dynamic-import round trip, and runs in a hook, not in a measured test.
  beforeAll(async () => {
    seed();
    let view!: ReturnType<typeof mount>;
    await act(async () => {
      view = mount();
    });
    if (!view.queryByTestId('boss-hp')) await view.findByTestId('boss-hp', {}, { timeout: 8000 });
    view.unmount();
  }, 15_000);

  beforeEach(() => {
    seed();
    counts.page = counts.score = counts.hud = counts.boss = 0;
  });

  it('a boss HP update re-renders only the boss view', () => {
    mountBattle();
    const before = { ...counts };
    expect(before.score).toBeGreaterThan(0);
    expect(before.hud).toBeGreaterThan(0);

    // Same shape the combat:boss_damaged handler writes: a new lobby object whose
    // players/tickets are shared, with a new boss.
    act(() => {
      const lobby = useGameState.getState().currentLobby!;
      useGameState.getState().setLobby({ ...lobby, boss: { ...lobby.boss!, currentHealth: 60 } });
    });

    expect(screen.getByTestId('boss-hp').textContent).toBe('60');
    expect(counts.boss).toBeGreaterThan(before.boss);
    expect(counts.page).toBe(before.page);
    expect(counts.score).toBe(before.score);
    expect(counts.hud).toBe(before.hud);
  });

  it('attack animations and the boss slice do not re-render the battle tree', () => {
    mountBattle();
    const before = { ...counts };

    act(() => {
      useGameState.getState().addAttackAnimation({ id: 'a1', playerId: 'p1', type: 'x' } as any);
      useGameState.setState({ currentBoss: { currentHealth: 10 } as any });
    });

    expect(counts.page).toBe(before.page);
    expect(counts.score).toBe(before.score);
    expect(counts.hud).toBe(before.hud);
  });
});

describe('the phone battle', () => {
  const mate = { ...me, id: 'p2', name: 'Mate', avatar: 'warrior', isHost: false };
  const combat = (hp: number) => ({ hp, maxHp: 100, isDowned: false });

  function seedPhone(over: { phase?: string; team?: string; voted?: boolean } = {}) {
    seed();
    const lobby = useGameState.getState().currentLobby!;
    const self = { ...me, team: over.team ?? 'developers', hasSubmittedScore: !!over.voted };
    useGameState.setState({
      currentPlayer: self as any,
      currentLobby: {
        ...lobby,
        gamePhase: over.phase ?? 'battle',
        players: [self, mate],
        teams: { developers: [self, mate], qa: [] },
        playerCombatStates: { p1: combat(100), p2: combat(100) },
      } as any,
    });
  }

  function mountPhone() {
    const view = mount();
    view.getByTestId('phone-battle');
    for (const key of Object.keys(phoneRenders)) delete phoneRenders[key];
    return view;
  }

  function patch(change: (lobby: any) => object) {
    act(() => {
      const lobby = useGameState.getState().currentLobby!;
      useGameState.getState().setLobby({ ...lobby, ...change(lobby) });
    });
  }

  beforeEach(() => {
    device.phone = true;
    // happy-dom lays nothing out, and the hero line needs room to draw its places.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(359);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(64);
  });
  afterEach(() => {
    device.phone = false;
    vi.restoreAllMocks();
  });

  it('a boss HP change renders the boss area only', () => {
    seedPhone();
    mountPhone();
    patch(lobby => ({ boss: { ...lobby.boss, currentHealth: 60 } }));
    expect(screen.getByRole('progressbar', { name: 'Boss HP' }).textContent).toBe('60/100 HP');
    expect(Object.keys(phoneRenders)).toEqual(['boss']);
  });

  it.each([
    ['a teammate', 'p2', ['place p2']],
    ['yourself', 'p1', ['bar', 'place p1']],
  ])('an HP change of %s renders that place, and the bar only for yourself', (_who, id, parts) => {
    seedPhone();
    mountPhone();
    patch(lobby => ({ playerCombatStates: { ...lobby.playerCombatStates, [id]: combat(40) } }));
    expect(Object.keys(phoneRenders).sort()).toEqual(parts);
  });

  it('picking a value renders the panel only', () => {
    seedPhone();
    mountPhone();
    act(() => screen.getByRole('button', { name: '5' }).click());
    expect(Object.keys(phoneRenders)).toEqual(['panel']);
  });

  it.each([
    ['voting', {}],
    ['voted', { voted: true }],
    ['spectator', { team: 'spectators' }],
    ['reveal', { phase: 'reveal' }],
    ['discussion', { phase: 'discussion' }],
  ])('has no walking pad and no SHOOT or JUMP button in %s (D-06)', (state, over) => {
    seedPhone(over);
    mountPhone();
    expect(screen.getByTestId('phone-battle').getAttribute('data-state')).toBe(state);
    expect(screen.queryByRole('button', { name: /^(shoot|jump|walk left|walk right|up|down)$/i })).toBeNull();
    expect(screen.queryByTestId('mobile-controls')).toBeNull();
  });
});

describe('idle PlayerController and stable remote avatars (perf trace F4/F5/F6)', () => {
  const handlers = new Map<string, (...args: any[]) => void>();
  let pcRenders = 0;

  // The real component, loaded once in a hook rather than in each test body.
  let PlayerController: ComponentType;
  beforeAll(async () => {
    ({ PlayerController } = await vi.importActual<
      typeof import('@/components/game/PlayerController')
    >('@/components/game/PlayerController'));
  }, 15_000);

  function mountController() {
    return render(
      <Profiler id="pc" onRender={() => { pcRenders++; }}>
        <PlayerController />
      </Profiler>,
    );
  }

  function playersPos(positions: Record<string, { x: number; y: number }>) {
    act(() => {
      handlers.get('players_pos')?.({ positions });
    });
  }

  beforeEach(() => {
    pcRenders = 0;
    for (const k of Object.keys(avatarRenders)) delete avatarRenders[k];
    handlers.clear();
    net.socket = {
      on: (event: string, fn: (...args: any[]) => void) => handlers.set(event, fn),
      off: (event: string) => handlers.delete(event),
      emit: vi.fn(),
    };
    const players = ['p1', 'p2', 'p3'].map(id => ({ id, name: id, avatar: 'warrior', team: 'developers' }));
    useGameState.setState({
      currentPlayer: players[0] as any,
      currentLobby: {
        id: 'ABC123',
        gamePhase: 'battle',
        players,
        playerPositions: { p1: { x: 50, y: 50 } },
        playerCombatStates: {},
      } as any,
    });
  });

  afterEach(() => {
    net.socket = null;
    vi.useRealTimers();
  });

  it('does not re-render while no movement key is held', () => {
    vi.useFakeTimers();
    const view = mountController();
    act(() => { vi.advanceTimersByTime(3000); }); // let the camera ease to its target and stop
    const before = pcRenders;

    act(() => { vi.advanceTimersByTime(500); });

    expect(pcRenders).toBe(before);
    view.unmount();
  });

  it('runs its movement interval only while a key is held', () => {
    vi.useFakeTimers();
    const view = mountController();
    act(() => { vi.advanceTimersByTime(3000); });
    expect(vi.getTimerCount()).toBeLessThanOrEqual(2); // cooldown/other timers only, no 16 ms tick

    const setIntervalSpy = vi.spyOn(global, 'setInterval');
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft', bubbles: true }));
    });
    expect(setIntervalSpy.mock.calls.some(c => c[1] === 16)).toBe(true);

    const clearSpy = vi.spyOn(global, 'clearInterval');
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowLeft', bubbles: true }));
    });
    expect(clearSpy).toHaveBeenCalled();
    const afterRelease = pcRenders;
    act(() => { vi.advanceTimersByTime(500); });
    expect(pcRenders).toBe(afterRelease);
    setIntervalSpy.mockRestore();
    clearSpy.mockRestore();
    view.unmount();
  });

  it('a position update for one remote player re-renders only that avatar', () => {
    const view = mountController();
    playersPos({ p2: { x: 20, y: 20 }, p3: { x: 70, y: 70 } });
    expect(avatarRenders.p2).toBeGreaterThan(0);
    expect(avatarRenders.p3).toBeGreaterThan(0);
    const before = { ...avatarRenders };

    playersPos({ p2: { x: 25, y: 20 }, p3: { x: 70, y: 70 } });

    expect(avatarRenders.p2).toBe(before.p2 + 1);
    expect(avatarRenders.p3).toBe(before.p3);
    view.unmount();
  });
});
