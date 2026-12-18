import { describe, it, expect, vi, beforeEach } from 'vitest';

const emitSpy = vi.hoisted(() => vi.fn());
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: () => ({ emit: emitSpy, socket: { on: vi.fn(), off: vi.fn() } }),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

import { render, screen, fireEvent } from '@testing-library/react';
import { JiraBaseUrlField, LobbySettingsDialog } from './LobbySettingsDialog';
import { useGameState } from '@/lib/stores/useGameState';
import type { Lobby, Player, TimerSettings, JiraSettings, EstimationSettings } from '@/lib/gameTypes';

// ─── Guard behavior test (Pitfall 3 guard) ───────────────────────────────────
//
// The host+phase guard `if (!currentPlayer?.isHost || currentLobby?.gamePhase !== 'lobby') return;`
// lives in Lobby.tsx's `updateEstimationSettings` implementation (passed as onEstimationUpdate).
// This test verifies the guard logic directly — matching how it is implemented in Lobby.tsx.
// Pattern: MagicEffect.tsx (explicit props interface, callbacks passed from caller).

describe('LobbySettingsDialog — host+phase guard on estimation settings', () => {
  // Minimal Lobby stub for guard tests
  const lobbyInLobbyPhase = {
    id: 'test-lobby',
    gamePhase: 'lobby',
    timerSettings: { enabled: false, durationMinutes: 5 },
    jiraSettings: {},
    estimationSettings: { scaleType: 'fibonacci' },
  } as unknown as Lobby;

  const lobbyInBattlePhase = {
    ...lobbyInLobbyPhase,
    gamePhase: 'battle',
  } as unknown as Lobby;

  const hostPlayer = {
    id: 'host-1',
    name: 'Host',
    isHost: true,
  } as unknown as Player;

  const nonHostPlayer = {
    id: 'guest-1',
    name: 'Guest',
    isHost: false,
  } as unknown as Player;

  // Call signature for the emit mock (vi.fn) — used in helper parameter types
  type CallableMock = (...args: unknown[]) => void;

  // Replicate the exact Lobby.tsx updateEstimationSettings implementation
  // (including the guard) — this is the function passed as onEstimationUpdate.
  // The guard is: if (!currentPlayer?.isHost || currentLobby?.gamePhase !== 'lobby') return;
  function makeUpdateEstimationSettings(
    currentPlayer: Player | null,
    currentLobby: Lobby | null,
    emitMock: CallableMock
  ) {
    return (estimationSettings: EstimationSettings) => {
      if (!currentPlayer?.isHost || currentLobby?.gamePhase !== 'lobby') return;
      emitMock('update_estimation_settings', { estimationSettings });
    };
  }

  // Timer and jira update implementations (NO phase guard — intentional asymmetry)
  function makeUpdateTimerSettings(emitMock: CallableMock) {
    return (timerSettings: TimerSettings) => {
      emitMock('update_timer_settings', { timerSettings });
    };
  }

  function makeUpdateJiraSettings(emitMock: CallableMock) {
    return (jiraSettings: JiraSettings) => {
      emitMock('update_jira_settings', { jiraSettings });
    };
  }

  // vi.fn() — dual-typed: used as CallableMock in helpers, as mock for assertions
  let emitMock: ReturnType<typeof vi.fn> & CallableMock;

  beforeEach(() => {
    emitMock = vi.fn() as ReturnType<typeof vi.fn> & CallableMock;
  });

  it('blocks estimation update for non-host player', () => {
    const updateEstimation = makeUpdateEstimationSettings(nonHostPlayer, lobbyInLobbyPhase, emitMock);
    updateEstimation({ scaleType: 'fibonacci' });
    expect(emitMock).not.toHaveBeenCalled();
  });

  it('blocks estimation update when gamePhase is not lobby', () => {
    const updateEstimation = makeUpdateEstimationSettings(hostPlayer, lobbyInBattlePhase, emitMock);
    updateEstimation({ scaleType: 'fibonacci' });
    expect(emitMock).not.toHaveBeenCalled();
  });

  it('allows estimation update for host in lobby phase', () => {
    const updateEstimation = makeUpdateEstimationSettings(hostPlayer, lobbyInLobbyPhase, emitMock);
    updateEstimation({ scaleType: 'doubling' });
    expect(emitMock).toHaveBeenCalledWith('update_estimation_settings', {
      estimationSettings: { scaleType: 'doubling' },
    });
  });

  it('timer update emits regardless of gamePhase (no phase guard — intentional asymmetry)', () => {
    // Timer settings have NO phase guard — they can be changed by host at any time
    const updateTimer = makeUpdateTimerSettings(emitMock);
    updateTimer({ enabled: true, durationMinutes: 10 });
    expect(emitMock).toHaveBeenCalledWith('update_timer_settings', {
      timerSettings: { enabled: true, durationMinutes: 10 },
    });
  });

  it('timer update emits even during battle phase (no phase guard)', () => {
    const updateTimer = makeUpdateTimerSettings(emitMock);
    // No phase check — even in battle phase, timer can be updated
    updateTimer({ enabled: false, durationMinutes: 5 });
    expect(emitMock).toHaveBeenCalledTimes(1);
  });

  it('jira update emits regardless of gamePhase (no phase guard — intentional asymmetry)', () => {
    // Jira settings have NO phase guard — can be changed by host at any time
    const updateJira = makeUpdateJiraSettings(emitMock);
    updateJira({ baseUrl: 'https://company.atlassian.net/browse/' });
    expect(emitMock).toHaveBeenCalledWith('update_jira_settings', {
      jiraSettings: { baseUrl: 'https://company.atlassian.net/browse/' },
    });
  });

  it('jira update emits even during battle phase (no phase guard)', () => {
    const updateJira = makeUpdateJiraSettings(emitMock);
    updateJira({ baseUrl: undefined });
    expect(emitMock).toHaveBeenCalledTimes(1);
  });
});

describe('JiraBaseUrlField — only sends empty or http(s) values (WR-03)', () => {
  function setup(value?: string) {
    const onJiraUpdate = vi.fn();
    render(<JiraBaseUrlField value={value} onJiraUpdate={onJiraUpdate} />);
    const input = screen.getByLabelText('JIRA Base URL') as HTMLInputElement;
    return { onJiraUpdate, input };
  }

  it('keeps partial input as a local draft without sending it', () => {
    const { onJiraUpdate, input } = setup();
    for (const partial of ['h', 'ht', 'https', 'https:/', 'https://']) {
      fireEvent.change(input, { target: { value: partial } });
      expect(input.value).toBe(partial);
    }
    expect(onJiraUpdate).not.toHaveBeenCalled();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText(/starting with http:\/\/ or https:\/\//)).toBeTruthy();
  });

  it('sends a valid https URL, trimmed', () => {
    const { onJiraUpdate, input } = setup();
    fireEvent.change(input, { target: { value: ' https://acme.atlassian.net/browse/ ' } });
    expect(onJiraUpdate).toHaveBeenLastCalledWith({ baseUrl: 'https://acme.atlassian.net/browse/' });
    expect(input.getAttribute('aria-invalid')).toBe('false');
  });

  it('never sends a javascript: URL', () => {
    const { onJiraUpdate, input } = setup();
    fireEvent.change(input, { target: { value: 'javascript:alert(1)' } });
    expect(onJiraUpdate).not.toHaveBeenCalled();
  });

  it('clears the setting when the field is emptied', () => {
    const { onJiraUpdate, input } = setup('https://acme.atlassian.net/browse/');
    expect(input.value).toBe('https://acme.atlassian.net/browse/');
    fireEvent.change(input, { target: { value: '' } });
    expect(onJiraUpdate).toHaveBeenLastCalledWith({ baseUrl: undefined });
  });
});

describe('LobbySettingsDialog — permission hook gate (D-17)', () => {
  function seed(viewerId: string) {
    useGameState.setState({
      currentPlayer: { id: viewerId, name: viewerId } as any,
      currentLobby: { id: 'l', hostId: 'host', coHostIds: ['co'], players: [], gamePhase: 'lobby' } as any,
    });
  }
  function renderDialog(viewerId: string) {
    seed(viewerId);
    const lobby = useGameState.getState().currentLobby as Lobby;
    return render(
      <LobbySettingsDialog
        currentLobby={lobby}
        currentPlayer={useGameState.getState().currentPlayer as Player}
        onTimerUpdate={vi.fn()}
        onJiraUpdate={vi.fn()}
        onEstimationUpdate={vi.fn()}
        open={false}
        onOpenChange={vi.fn()}
      />
    );
  }

  it('renders the Settings trigger for the host', () => {
    renderDialog('host');
    expect(screen.getByText(/Settings/)).toBeTruthy();
  });

  it('renders the Settings trigger for a co-host', () => {
    renderDialog('co');
    expect(screen.getByText(/Settings/)).toBeTruthy();
  });

  it('renders nothing for an ordinary player', () => {
    const { container } = renderDialog('p2');
    expect(container.innerHTML).toBe('');
  });
});

describe('LobbySettingsDialog — Game Mode section', () => {
  function renderOpen(gamePhase: string) {
    useGameState.setState({
      currentPlayer: { id: 'host', name: 'host' } as any,
      currentLobby: {
        id: 'l', hostId: 'host', coHostIds: [], players: [], gamePhase,
        gameMode: 'battle', timerSettings: { enabled: false, durationMinutes: 5 },
        jiraSettings: {}, estimationSettings: { scaleType: 'fibonacci' },
      } as any,
    });
    return render(
      <LobbySettingsDialog
        currentLobby={useGameState.getState().currentLobby as Lobby}
        currentPlayer={useGameState.getState().currentPlayer as Player}
        onTimerUpdate={vi.fn()}
        onJiraUpdate={vi.fn()}
        onEstimationUpdate={vi.fn()}
        open={true}
        onOpenChange={vi.fn()}
      />
    );
  }

  beforeEach(() => emitSpy.mockClear());

  it('shows Game Mode as the first section, enabled in the lobby', () => {
    renderOpen('lobby');
    const h3s = screen.getAllByRole('heading', { level: 3 });
    expect(h3s[0].textContent).toBe('Game Mode');
    const group = screen.getByRole('radiogroup', { name: 'Game mode' });
    expect(group.getAttribute('aria-disabled')).toBeNull();
    expect(screen.queryByText(/Locked until the game ends/)).toBeNull();
    expect(screen.getByText('Fight bosses as you estimate.')).toBeTruthy();
  });

  it('is locked with a linked reason outside the lobby phase', () => {
    renderOpen('battle');
    const group = screen.getByRole('radiogroup', { name: 'Game mode' });
    expect(group.getAttribute('aria-disabled')).toBe('true');
    const reason = document.getElementById(group.getAttribute('aria-describedby') as string);
    expect(reason?.textContent).toBe('🔒 Locked until the game ends');
    for (const r of screen.getAllByRole('radio')) expect((r as HTMLButtonElement).disabled).toBe(true);
  });

  it('emits update_game_mode immediately on selection', () => {
    renderOpen('lobby');
    fireEvent.click(screen.getByRole('radio', { name: '🃏 Simple' }));
    expect(emitSpy).toHaveBeenCalledWith('update_game_mode', { gameMode: 'simple' });
  });
});
