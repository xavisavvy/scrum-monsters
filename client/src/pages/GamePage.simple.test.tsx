import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import GamePage from './GamePage';

const { handlers, toastMock, themeCalls, mockSocket } = vi.hoisted(() => {
  const handlers = new Map<string, (d: any) => void>();
  return {
    handlers,
    themeCalls: [] as boolean[],
    toastMock: Object.assign(vi.fn(), { success: vi.fn(), info: vi.fn(), error: vi.fn() }),
    mockSocket: {
      on: (e: string, h: (d: any) => void) => void handlers.set(e, h),
      off: vi.fn(),
      connected: true,
    },
  };
});

vi.mock('sonner', () => ({ toast: toastMock }));
vi.mock('@/lib/stores/useWebSocket', () => {
  const api = {
    socket: mockSocket,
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
  useAudio: (selector?: (s: any) => unknown) => { const api = { fadeOutMenuMusic: vi.fn() }; return selector ? selector(api) : api; },
}));
vi.mock('@/lib/hooks/useLobbyTheme', () => ({ useLobbyTheme: (active: boolean) => { themeCalls.push(active); } }));
vi.mock('@/components/tutorial/TutorialOverlay', () => ({ TutorialOverlay: () => null }));
vi.mock('@/components/ui/YoutubeAudioPlayer', () => ({ YoutubeAudioPlayer: () => null }));
vi.mock('@/components/seo/PageMeta', () => ({ PageMeta: () => null }));
vi.mock('@/components/game/BattleScreen', () => ({ BattleScreen: () => <div data-testid="battle-screen" /> }));
vi.mock('@/components/game/simple/SimpleScreen', () => ({ SimpleScreen: () => <div data-testid="simple-screen" /> }));
vi.mock('@/components/game/simple/SimpleReport', () => ({ SimpleReport: () => <div data-testid="simple-report" /> }));
vi.mock('@/components/game/Lobby', () => ({ Lobby: (p: any) => <button data-testid="lobby" onClick={p.onChangeCharacter} /> }));
vi.mock('@/components/game/AvatarSelection', () => ({ AvatarSelection: (p: any) => <button data-testid="avatar" onClick={p.onDone} /> }));
vi.mock('@/components/game/endScreens/battleSlots', () => ({
  BattleTicketArt: () => null,
  BattleTicketHeadline: () => null,
  BattleVictoryArt: () => null,
  BattleVictoryHeadline: () => null,
  BattleVictorySubhead: () => null,
  BattleReport: () => null,
  BattleDefeatArt: () => null,
  BattleDefeatHeadline: () => null,
}));
vi.mock('@/components/game/endScreens/TicketCompleteScreen', () => ({
  TicketCompleteScreen: (p: any) => (
    <div data-testid="ticket-complete-screen" data-has-art={String(!!p.art)} data-has-headline={String(!!p.headline)} data-abandon-label={p.abandonLabel ?? ''} />
  ),
}));
vi.mock('@/components/game/endScreens/VictoryScreen', () => ({
  VictoryScreen: (p: any) => (
    <div data-testid="victory-screen" data-has-art={String(!!p.art)} data-has-headline={String(!!p.headline)} data-has-subhead={String(!!p.subhead)} data-has-report={String(!!p.report)}>
      {p.report}
    </div>
  ),
}));
vi.mock('@/components/game/endScreens/GameOverScreen', () => ({
  GameOverScreen: (p: any) => (
    <div data-testid="game-over-screen" data-has-art={String(!!p.art)} data-has-report={String(!!p.report)}>
      {p.headline}
      {p.report}
    </div>
  ),
}));

function renderPhase(gameMode: 'simple' | 'battle', gamePhase: string, isBattleUnmounting = false) {
  useGameState.setState({
    currentLobby: { id: 'ABC123', gameMode, gamePhase, tickets: [], completedTickets: [] } as any,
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

describe('GamePage Simple routing', () => {
  beforeEach(() => {
    handlers.clear();
    themeCalls.length = 0;
    toastMock.mockClear();
  });

  it.each(['battle', 'scoring', 'reveal', 'discussion'])('simple %s renders SimpleScreen only', async (phase) => {
    renderPhase('simple', phase);
    expect(await screen.findByTestId('simple-screen')).toBeTruthy();
    expect(screen.queryByTestId('battle-screen')).toBeNull();
  });

  it('simple battle with isBattleUnmounting shows no splash', async () => {
    renderPhase('simple', 'battle', true);
    expect(await screen.findByTestId('simple-screen')).toBeTruthy();
    expect(screen.queryByText(/Entering Battle/)).toBeNull();
  });

  it('simple next_level has no battle slots and End Session label', async () => {
    renderPhase('simple', 'next_level');
    const el = await screen.findByTestId('ticket-complete-screen');
    expect(el.getAttribute('data-has-art')).toBe('false');
    expect(el.getAttribute('data-has-headline')).toBe('false');
    expect(el.getAttribute('data-abandon-label')).toBe('End Session');
  });

  it('simple victory has report only', async () => {
    renderPhase('simple', 'victory');
    const el = await screen.findByTestId('victory-screen');
    expect(el.getAttribute('data-has-art')).toBe('false');
    expect(el.getAttribute('data-has-subhead')).toBe('false');
    expect(el.getAttribute('data-has-headline')).toBe('false');
    expect(el.getAttribute('data-has-report')).toBe('true');
  });

  it('simple game_over has neutral headline and report', async () => {
    renderPhase('simple', 'game_over');
    const el = await screen.findByTestId('game-over-screen');
    expect(el.getAttribute('data-has-art')).toBe('false');
    expect(el.getAttribute('data-has-report')).toBe('true');
    expect(el.textContent).toContain('The host ended the session');
  });

  it('changing character goes back to the lobby when done, and gives way to a battle', async () => {
    renderPhase('simple', 'lobby');
    fireEvent.click(await screen.findByTestId('lobby'));
    fireEvent.click(await screen.findByTestId('avatar'));
    fireEvent.click(await screen.findByTestId('lobby'));
    await screen.findByTestId('avatar');
    const phase = (gamePhase: string) => act(() => useGameState.setState(s => ({ currentLobby: { ...s.currentLobby!, gamePhase } as any })));
    phase('battle');
    expect(await screen.findByTestId('simple-screen')).toBeTruthy();
    phase('lobby');
    expect(await screen.findByTestId('lobby')).toBeTruthy();
    expect(screen.queryByTestId('avatar')).toBeNull();
  });

  it('battle lobby keeps battle routing', async () => {
    const { unmount } = renderPhase('battle', 'battle');
    expect(await screen.findByTestId('battle-screen')).toBeTruthy();
    expect(screen.queryByTestId('simple-screen')).toBeNull();
    unmount();
    renderPhase('battle', 'victory');
    const el = await screen.findByTestId('victory-screen');
    expect(el.getAttribute('data-has-art')).toBe('true');
  });

  it('useLobbyTheme is active for simple round phases only', () => {
    renderPhase('simple', 'discussion');
    expect(themeCalls.at(-1)).toBe(true);
    themeCalls.length = 0;
    renderPhase('simple', 'lobby');
    expect(themeCalls.at(-1)).toBe(false);
    themeCalls.length = 0;
    renderPhase('battle', 'battle');
    expect(themeCalls.at(-1)).toBe(false);
  });
});

describe('GamePage throw title', () => {
  beforeEach(() => {
    handlers.clear();
    useGameState.setState({
      sessionSummaries: {} as any,
      throwTitle: { names: ['Sam'], count: 14 },
    });
  });
  afterEach(() => {
    useGameState.setState({ throwTitle: null });
  });

  it.each([
    ['victory', 'victory-screen'],
    ['game_over', 'game-over-screen'],
  ])('simple %s shows the card below the report, outside it', async (phase, testId) => {
    renderPhase('simple', phase);
    const screenEl = await screen.findByTestId(testId);
    const report = screen.getByTestId('simple-report');
    const title = screen.getByText('Tomato Magnet');
    expect(screenEl.contains(title)).toBe(true);
    expect(report.contains(title)).toBe(false);
    expect(report.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('a spectator with no summary of their own still sees it', async () => {
    useGameState.setState({
      currentLobby: { id: 'ABC123', gameMode: 'simple', gamePhase: 'victory', tickets: [], completedTickets: [] } as any,
      currentPlayer: { id: 's1', team: 'spectators', hasSelectedAvatar: true } as any,
    });
    render(
      <MemoryRouter initialEntries={['/game/ABC123']}>
        <Routes>
          <Route path="/game/:lobbyId" element={<GamePage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('Tomato Magnet')).toBeTruthy();
    expect(screen.getByText('hit 14 times')).toBeTruthy();
  });

  it('battle victory never shows it', async () => {
    renderPhase('battle', 'victory');
    await screen.findByTestId('victory-screen');
    expect(screen.queryByText('Tomato Magnet')).toBeNull();
  });
});

describe('GamePage mode-switch toast', () => {
  beforeEach(() => {
    handlers.clear();
    toastMock.mockClear();
  });

  it('toasts with the switcher name and a fixed id', async () => {
    renderPhase('simple', 'lobby');
    await vi.waitFor(() => expect(handlers.has('session:settings_updated')).toBe(true));
    handlers.get('session:settings_updated')!({ gameMode: 'simple', changedByName: 'Ana' });
    expect(toastMock).toHaveBeenCalledWith(
      'Ana switched to Simple mode',
      expect.objectContaining({ id: 'game-mode-switched', description: 'Ready was cleared. Ready up again.' }),
    );
  });

  it('falls back to a nameless title for battle', async () => {
    renderPhase('simple', 'lobby');
    await vi.waitFor(() => expect(handlers.has('session:settings_updated')).toBe(true));
    handlers.get('session:settings_updated')!({ gameMode: 'battle' });
    expect(toastMock).toHaveBeenCalledWith('The game mode changed to Battle', expect.any(Object));
  });

  it('does not toast when gameMode is absent', async () => {
    renderPhase('simple', 'lobby');
    await vi.waitFor(() => expect(handlers.has('session:settings_updated')).toBe(true));
    handlers.get('session:settings_updated')!({ maxPlayers: 4 });
    expect(toastMock).not.toHaveBeenCalled();
  });
});
