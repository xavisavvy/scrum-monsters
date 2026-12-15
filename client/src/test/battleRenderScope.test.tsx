/**
 * Render-scope proof for 55.1-PERF-TRACE.md F1/F2/F4/F5/F6.
 *
 * A battle store update (boss HP, attack animations) must re-render only the
 * components that read the changed slice, not the whole battle tree from
 * GamePage down.
 */
import { render, screen, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import GamePage from '@/pages/GamePage';

const counts = vi.hoisted(() => ({ page: 0, score: 0, hud: 0, boss: 0 }));

vi.mock('@/lib/stores/useWebSocket', () => {
  const api = {
    socket: null,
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
vi.mock('@/components/game/Discussion', () => ({ Discussion: () => null }));
vi.mock('@/components/game/EmoteModal', () => ({ EmoteModal: () => null }));
vi.mock('@/components/game/TeamCompetitionModal', () => ({ TeamCompetitionModal: () => null }));
vi.mock('@/components/game/FloatingXPManager', () => ({ FloatingXPManager: () => null }));
vi.mock('@/components/game/LevelUpCelebration', () => ({ LevelUpCelebration: () => null }));
vi.mock('@/components/game/AbilityBar', () => ({ AbilityBar: () => null }));
vi.mock('@/components/game/combat/ItemBar', () => ({ ItemBar: () => null }));
vi.mock('@/components/game/CountdownOverlay', () => ({ CountdownOverlay: () => null }));
vi.mock('@/components/game/ComboNotification', () => ({ ComboNotification: () => null }));
vi.mock('@/components/game/RotateDeviceOverlay', () => ({ RotateDeviceOverlay: () => null }));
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

describe('battle render scope (perf trace F1/F2)', () => {
  beforeEach(() => {
    seed();
    counts.page = counts.score = counts.hud = counts.boss = 0;
  });

  it('a boss HP update re-renders only the boss view', async () => {
    mount();
    await screen.findByTestId('boss-hp');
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

  it('attack animations and the boss slice do not re-render the battle tree', async () => {
    mount();
    await screen.findByTestId('boss-hp');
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
