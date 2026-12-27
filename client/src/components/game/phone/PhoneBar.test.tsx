import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { useProgression } from '@/lib/stores/useProgression';
import { BattleFloats } from './BattleFloats';
import { createPhoneArena, PhoneArenaContext } from './phoneArena';
import { PhoneBar } from './PhoneBar';

const mounted = vi.hoisted(() => ({
  celebration: [] as unknown[],
  numbers: [] as unknown[],
  tracker: [] as unknown[],
  levelUp: [] as unknown[],
}));
vi.mock('../TeamCelebration', () => ({
  TeamCelebration: (props: { contained?: boolean }) => {
    mounted.celebration.push(props.contained);
    return <i data-testid="celebration" />;
  },
}));
vi.mock('../FloatingXPManager', () => ({
  FloatingXPManager: (props: { contained?: boolean }) => {
    mounted.numbers.push(props.contained);
    return <i data-testid="numbers" />;
  },
}));
vi.mock('../TeamPerformanceTracker', () => ({
  TeamPerformanceTracker: () => <i data-testid="tracker" />,
}));
vi.mock('../LevelUpCelebration', () => ({
  LevelUpCelebration: () => <i data-testid="level-up" />,
}));

function seed({ role = 'player', phase = 'battle' } = {}) {
  const me = { id: 'p1', name: 'Ada', avatar: 'wizard', team: 'developers' };
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: {
      id: 'L1',
      hostId: role === 'host' ? 'p1' : 'x',
      coHostIds: role === 'cohost' ? ['p1'] : [],
      players: [me],
      gamePhase: phase,
      tickets: [{ id: 't1' }, { id: 't2' }],
      completedTickets: [],
      playerCombatStates: { p1: { hp: 80, maxHp: 100 } },
    } as any,
  });
}

const portrait = () => screen.getByRole('button', { name: 'Your hero: Ada, Wizard. Show details' });
const health = () => screen.getByRole('button', { name: 'Your HP 80 of 100' });

describe('PhoneBar', () => {
  beforeEach(() => seed());

  it('names your health and the tickets done', () => {
    render(<PhoneBar />);
    expect(health()).toBeTruthy();
    expect(screen.getByRole('img', { name: '0 of 2 tickets done' }).textContent).toBe('0/2');
    expect(screen.getByTestId('phone-bar').parentElement!.getAttribute('data-hint-target')).toBe('player-hud');
    expect(portrait().getAttribute('data-hint-target')).toBe('player-info');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each([
    ['host', 'Host'],
    ['cohost', 'Co-host'],
  ])('shows the details of a %s', (role, label) => {
    seed({ role });
    render(<PhoneBar />);
    fireEvent.click(portrait());
    const details = screen.getByRole('dialog', { name: 'Your hero' });
    for (const text of ['Ada', 'Wizard', 'Developers', label, 'Lv 1']) {
      expect(within(details).getByText(text)).toBeTruthy();
    }
    expect(within(details).getByRole('progressbar')).toBeTruthy();
  });

  it('opens from the health bar, with no role for a player', () => {
    render(<PhoneBar />);
    fireEvent.click(health());
    const details = screen.getByRole('dialog', { name: 'Your hero' });
    expect(within(details).queryByText(/host/i)).toBeNull();
    fireEvent.click(health());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('draws nothing without a player', () => {
    useGameState.setState({ currentPlayer: null });
    const { container } = render(<PhoneBar />);
    expect(container.innerHTML).toBe('');
  });
});

describe('BattleFloats', () => {
  const show = () =>
    render(
      <PhoneArenaContext.Provider value={createPhoneArena(() => {})}>
        <BattleFloats />
      </PhoneArenaContext.Provider>,
    );
  const count = (id: string) => screen.queryAllByTestId(id).length;
  const levelUp = () => useProgression.setState({ levelUp: { active: true, oldLevel: 1, newLevel: 2, triggeredAt: 0 } });

  beforeEach(() => {
    useProgression.setState({ levelUp: null });
    Object.values(mounted).forEach(list => (list.length = 0));
  });

  it('mounts each celebration once in battle, kept over the boss', () => {
    seed();
    show();
    expect(count('level-up')).toBe(0);
    act(levelUp);
    for (const id of ['celebration', 'numbers', 'tracker', 'level-up']) expect(count(id), id).toBe(1);
    const area = screen.getByTestId('phone-floats');
    expect(area.hasAttribute('data-over-boss')).toBe(true);
    expect(area.contains(screen.getByTestId('celebration'))).toBe(true);
    expect(area.contains(screen.getByTestId('numbers'))).toBe(true);
    expect(area.contains(screen.getByTestId('level-up'))).toBe(false);
    expect(mounted.celebration).toContain(true);
    expect(mounted.numbers).toContain(true);
  });

  it.each([
    ['discussion', ['celebration', 'tracker']],
    ['reveal', []],
  ])('mounts in %s what desktop mounts', (phase, shown) => {
    seed({ phase });
    levelUp();
    show();
    for (const id of ['celebration', 'numbers', 'tracker', 'level-up']) {
      expect(count(id), id).toBe((shown as string[]).includes(id) ? 1 : 0);
    }
  });
});

describe('kept inside the box on phones', () => {
  it('starts experience numbers from the parent box, not the window', async () => {
    const { FloatingXPManager } = await vi.importActual<typeof import('../FloatingXPManager')>('../FloatingXPManager');
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
    const height = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
    useProgression.setState({ pendingXPGains: [{ id: 'g', amount: 5, source: 'vote', timestamp: 0 }] });
    const view = render(<FloatingXPManager contained />);
    const number = screen.getByText('+5 XP');
    expect([number.style.left, number.style.top]).toEqual(['150px', '120px']);
    view.unmount();
    width.mockRestore();
    height.mockRestore();
    useProgression.setState({ pendingXPGains: [] });
  });

  it.each([
    [true, 'absolute'],
    [false, 'fixed'],
  ])('places the team celebration (contained: %s)', async (contained, position) => {
    const { TeamCelebration } = await vi.importActual<typeof import('../TeamCelebration')>('../TeamCelebration');
    seed();
    const team = { achievements: [] as string[], currentStreak: 0, totalStoryPoints: 0 };
    useGameState.setState(s => ({
      currentLobby: {
        ...s.currentLobby!,
        teamCompetition: { developers: { ...team, achievements: ['First Blood'] }, qa: team } as any,
      },
    }));
    const { container } = render(<TeamCelebration contained={contained} />);
    const list = container.firstElementChild!;
    expect(list.classList.contains(position)).toBe(true);
    expect(list.innerHTML.includes('animate-bounce')).toBe(!contained);
  });
});
