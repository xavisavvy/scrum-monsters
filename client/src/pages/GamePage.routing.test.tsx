import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import GamePage from './GamePage';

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
vi.mock('@/lib/stores/useAudio', () => ({
  useAudio: () => ({ fadeOutMenuMusic: vi.fn() }),
}));
vi.mock('@/components/tutorial/TutorialOverlay', () => ({ TutorialOverlay: () => null }));
vi.mock('@/components/ui/YoutubeAudioPlayer', () => ({ YoutubeAudioPlayer: () => null }));
vi.mock('@/components/seo/PageMeta', () => ({ PageMeta: () => null }));
vi.mock('@/components/game/BattleScreen', () => ({
  BattleScreen: () => <div data-testid="battle-screen" />,
}));
vi.mock('@/components/game/Lobby', () => ({ Lobby: () => <div data-testid="lobby" /> }));
vi.mock('@/components/game/AvatarSelection', () => ({ AvatarSelection: () => <div data-testid="avatar" /> }));
vi.mock('@/components/game/endScreens/battleSlots', () => ({
  BattleTicketArt: () => null,
  BattleTicketHeadline: () => null,
  BattleVictoryArt: () => null,
  BattleVictorySubhead: () => null,
  BattleReport: () => null,
  BattleDefeatArt: () => null,
  BattleDefeatHeadline: () => null,
}));
vi.mock('@/components/game/endScreens/TicketCompleteScreen', () => ({
  TicketCompleteScreen: (p: any) => (
    <div data-testid="ticket-complete-screen" data-has-art={String(!!p.art)} data-has-headline={String(!!p.headline)} />
  ),
}));
vi.mock('@/components/game/endScreens/VictoryScreen', () => ({
  VictoryScreen: (p: any) => (
    <div data-testid="victory-screen" data-has-art={String(!!p.art)} data-has-subhead={String(!!p.subhead)} data-has-report={String(!!p.report)} />
  ),
}));
vi.mock('@/components/game/endScreens/GameOverScreen', () => ({
  GameOverScreen: (p: any) => (
    <div data-testid="game-over-screen" data-has-art={String(!!p.art)} data-has-headline={String(!!p.headline)} data-has-report={String(!!p.report)} />
  ),
}));

const END_IDS = ['ticket-complete-screen', 'victory-screen', 'game-over-screen'];

function renderPhase(gamePhase: string, isBattleUnmounting = false) {
  useGameState.setState({
    currentLobby: { id: 'ABC123', gamePhase, tickets: [], completedTickets: [] } as any,
    currentPlayer: { id: 'p1', hasSelectedAvatar: true, isHost: true } as any,
    isBattleUnmounting,
  });
  return render(
    <MemoryRouter initialEntries={['/game/ABC123']}>
      <Routes>
        <Route path="/game/:lobbyId" element={<GamePage />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('GamePage phase routing', () => {
  beforeEach(() => {
    useGameState.setState({ currentLobby: null, currentPlayer: null } as any);
  });

  it('routes victory to VictoryScreen with slots', async () => {
    renderPhase('victory');
    const el = await screen.findByTestId('victory-screen');
    expect(el.dataset.hasArt).toBe('true');
    expect(el.dataset.hasSubhead).toBe('true');
    expect(el.dataset.hasReport).toBe('true');
    expect(screen.queryByTestId('battle-screen')).toBeNull();
  });

  it('routes next_level to TicketCompleteScreen with slots', async () => {
    renderPhase('next_level');
    const el = await screen.findByTestId('ticket-complete-screen');
    expect(el.dataset.hasArt).toBe('true');
    expect(el.dataset.hasHeadline).toBe('true');
    expect(screen.queryByTestId('battle-screen')).toBeNull();
  });

  it('routes game_over to GameOverScreen with slots', async () => {
    renderPhase('game_over');
    const el = await screen.findByTestId('game-over-screen');
    expect(el.dataset.hasArt).toBe('true');
    expect(el.dataset.hasHeadline).toBe('true');
    expect(el.dataset.hasReport).toBe('true');
    expect(screen.queryByTestId('battle-screen')).toBeNull();
  });

  it.each(['battle', 'scoring', 'reveal', 'discussion'])('routes %s to BattleScreen only', async phase => {
    renderPhase(phase);
    await screen.findByTestId('battle-screen');
    for (const id of END_IDS) expect(screen.queryByTestId(id)).toBeNull();
  });

  it('victory ignores isBattleUnmounting', async () => {
    renderPhase('victory', true);
    await screen.findByTestId('victory-screen');
    expect(screen.queryByText(/Entering Battle/)).toBeNull();
  });

  it('lobby still renders Lobby', async () => {
    renderPhase('lobby');
    await screen.findByTestId('lobby');
  });
});
