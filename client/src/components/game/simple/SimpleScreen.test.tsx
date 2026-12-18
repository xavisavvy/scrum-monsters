import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { useGameState } from '@/lib/stores/useGameState';
import { SimpleScreen } from './SimpleScreen';

vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector?: (s: unknown) => unknown) => {
    const state = { emit: vi.fn(), socket: null };
    return selector ? selector(state) : state;
  },
}));
vi.mock('@/components/game/Discussion', () => ({ Discussion: () => <div data-testid="discussion" /> }));
vi.mock('../Discussion', () => ({
  Discussion: ({ hideObjectiveCard }: { hideObjectiveCard?: boolean }) => (
    <div data-testid="discussion" data-hide-objective={String(!!hideObjectiveCard)} />
  ),
}));
vi.mock('@/components/ui/MusicControls', () => ({ MusicControls: () => null }));
vi.mock('framer-motion', async (orig) => ({
  ...(await orig<typeof import('framer-motion')>()),
  motion: new Proxy(
    {},
    {
      get: (_t, tag: string) =>
        ({ initial, animate, exit, transition, whileHover, whileTap, layout, ...rest }: any) => {
          const Tag = tag as any;
          return <Tag {...rest} />;
        },
    },
  ),
}));
vi.mock('../TimerDisplay', () => ({ TimerDisplay: () => null }));

type Role = 'host' | 'player';
function seed(opts: { phase?: string; role?: Role; team?: string; voted?: boolean; offline?: string[] } = {}) {
  const { phase = 'battle', role = 'player', team = 'developers', voted = false, offline = [] } = opts;
  const me = { id: 'p1', name: 'Me', team, avatar: 'wizard', hasSubmittedScore: voted };
  const other = { id: 'p2', name: 'Other', team: 'qa', avatar: 'paladin', hasSubmittedScore: false };
  const spec = { id: 'p3', name: 'Watcher', team: 'spectators', avatar: 'paladin' };
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: {
      id: 'L1',
      gameMode: 'simple',
      gamePhase: phase,
      hostId: role === 'host' ? 'p1' : 'p2',
      coHostIds: [],
      players: [me, other, spec],
      offlinePlayerIds: offline,
      tickets: [],
      currentTicket: { id: 't1', title: 'T-1', description: 'd' },
    } as any,
  });
}

describe('SimpleScreen', () => {
  beforeEach(() => seed());

  it('renders ticket, status, deck and voter list for a developer', () => {
    render(<SimpleScreen />);
    expect(screen.getByTestId('simple-screen')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('T-1');
    expect(screen.getByText('Pick a card to vote.')).toBeTruthy();
    expect(screen.getByText('Submit Your Estimate')).toBeTruthy();
    expect(screen.getByText('Who has voted')).toBeTruthy();
  });

  it('shows waiting status after voting', () => {
    seed({ voted: true });
    render(<SimpleScreen />);
    expect(screen.getByText('Waiting for the others…')).toBeTruthy();
  });

  it('spectator sees voter list but no deck', () => {
    seed({ team: 'spectators' });
    render(<SimpleScreen />);
    expect(screen.getByText("You're watching this round.")).toBeTruthy();
    expect(screen.getByText('Who has voted')).toBeTruthy();
    expect(screen.queryByText('Submit Your Estimate')).toBeNull();
  });

  it('discussion shows Discussion, hides deck and list, non-host waits', () => {
    seed({ phase: 'discussion' });
    render(<SimpleScreen />);
    expect(screen.getByTestId('discussion')).toBeTruthy();
    // WR-04: SimpleTicketCard already shows the ticket, so Discussion hides its own card.
    expect(screen.getByTestId('discussion').getAttribute('data-hide-objective')).toBe('true');
    expect(screen.getByText('Votes are in. Discuss and agree on an estimate.')).toBeTruthy();
    expect(screen.getByText('Waiting for host…')).toBeTruthy();
    expect(screen.queryByText('Submit Your Estimate')).toBeNull();
    expect(screen.queryByText('Who has voted')).toBeNull();
  });

  it('host sees the host controls nav, player does not', () => {
    seed({ role: 'host' });
    const { unmount } = render(<SimpleScreen />);
    expect(screen.getByRole('navigation', { name: /host controls/i })).toBeTruthy();
    unmount();
    seed({ role: 'player' });
    render(<SimpleScreen />);
    expect(screen.queryByRole('navigation', { name: /host controls/i })).toBeNull();
  });

  it('voter list excludes spectators and marks self and offline', () => {
    seed({ offline: ['p2'] });
    render(<SimpleScreen />);
    expect(screen.queryByText('Watcher')).toBeNull();
    expect(screen.getByText(/Me \(you\)/)).toBeTruthy();
    expect(screen.getByText('(offline)')).toBeTruthy();
  });

  it('source has no combat widgets or WebGL', () => {
    const src = fs.readFileSync(path.resolve(__dirname, 'SimpleScreen.tsx'), 'utf8');
    for (const name of [
      'BossDisplay', 'AbilityBar', 'ItemBar', 'PlayerHUD', 'PlayerController', 'useLobbyMovement',
      'DownedOverlay', 'CountdownOverlay', 'ComboNotification', 'RotateDeviceOverlay', 'TavernScene',
      '@react-three', 'battle-mode-no-scroll',
    ]) {
      expect(src).not.toContain(name);
    }
  });
});
