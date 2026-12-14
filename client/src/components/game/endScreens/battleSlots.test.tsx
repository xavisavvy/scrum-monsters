import { render, screen } from '@testing-library/react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import {
  BattleTicketArt,
  BattleTicketHeadline,
  BattleVictoryArt,
  BattleVictorySubhead,
  BattleReport,
  BattleDefeatArt,
  BattleDefeatHeadline,
  getDefeatImage,
} from './battleSlots';

let reduced = false;
vi.mock('framer-motion', async (orig) => ({
  ...(await orig<any>()),
  useReducedMotion: () => reduced,
}));

const phases: string[] = [];
vi.mock('@/lib/victoryImages', () => ({
  usePhaseVictoryImage: (phase?: string) => {
    phases.push(String(phase));
    return `/images/victory-${phase}.png`;
  },
}));

const summary = {
  totalVotes: 7,
  consensusCount: 3,
  averageVotingSpeedMs: 4000,
  totalDamageDealt: 123,
  bossesDefeated: 2,
  revives: 1,
  deaths: 1,
  itemsUsed: 4,
};

afterEach(() => {
  useGameState.setState({ currentPlayer: null, sessionSummaries: null } as any);
  phases.length = 0;
  reduced = false;
  useGameState.setState({ currentLobby: null } as any);
});

describe('battle ticket / victory slots', () => {
  it('BattleTicketArt uses next_level image', () => {
    render(<BattleTicketArt />);
    const img = screen.getByAltText('Boss Defeated!');
    expect(img.className).toContain('w-24 h-24');
    expect(img.getAttribute('src')).toBe('/images/victory-next_level.png');
    expect(phases).toContain('next_level');
  });

  it('BattleTicketHeadline', () => {
    render(<BattleTicketHeadline />);
    const h = screen.getByRole('heading', { level: 2, name: 'Boss Defeated!' });
    expect(h.className).toContain('text-xl font-bold text-green-400');
  });

  it('BattleVictoryArt uses victory image', () => {
    render(<BattleVictoryArt />);
    const img = screen.getByAltText('Victory!');
    expect(img.className).toContain('w-32 h-32');
    expect(img.getAttribute('src')).toBe('/images/victory-victory.png');
  });

  it('BattleVictorySubhead', () => {
    render(<BattleVictorySubhead />);
    const p = screen.getByText('The team has defeated all bosses!');
    expect(p.tagName).toBe('P');
    expect(p.className).toContain('text-sm');
  });
});

describe('BattleReport', () => {
  it('renders the stats card from the store', () => {
    useGameState.setState({
      currentPlayer: { id: 'p1' },
      sessionSummaries: { p1: summary },
    } as any);
    render(<BattleReport title="Battle Report" />);
    expect(screen.getByText('Battle Report')).toBeTruthy();
  });

  it('renders nothing when summaries are null', () => {
    useGameState.setState({ currentPlayer: { id: 'p1' }, sessionSummaries: null } as any);
    const { container } = render(<BattleReport title="Battle Report" />);
    expect(container.innerHTML).toBe('');
  });

  it('renders nothing when there is no current player', () => {
    useGameState.setState({ currentPlayer: null, sessionSummaries: { p1: summary } } as any);
    const { container } = render(<BattleReport title="Battle Report" />);
    expect(container.innerHTML).toBe('');
  });
});

describe('defeat slots', () => {
  it('getDefeatImage maps and falls back', () => {
    expect(getDefeatImage('bug-hydra.png')).toBe('/images/bosses/bug-hydra.png');
    expect(getDefeatImage('unknown.png')).toBe('/images/defeat.png');
    expect(getDefeatImage(undefined)).toBe('/images/defeat.png');
    expect(getDefeatImage('constructor')).toBe('/images/defeat.png');
  });

  it('BattleDefeatArt uses boss sprite and pulses unless reduced motion', () => {
    useGameState.setState({ currentLobby: { boss: { name: 'Bug Hydra', sprite: 'bug-hydra.png' } } } as any);
    const { unmount } = render(<BattleDefeatArt />);
    const img = screen.getByAltText('Boss');
    expect(img.getAttribute('src')).toBe('/images/bosses/bug-hydra.png');
    expect(img.className).toContain('w-64 h-64');
    expect(img.className).toContain('animate-pulse');
    unmount();
    reduced = true;
    render(<BattleDefeatArt />);
    expect(screen.getByAltText('Boss').className).not.toContain('animate-pulse');
  });

  it('BattleDefeatHeadline copy', () => {
    useGameState.setState({ currentLobby: { boss: { name: 'Bug Hydra', sprite: 'x' } } } as any);
    render(<BattleDefeatHeadline />);
    expect(screen.getByRole('heading', { level: 2 }).className).toContain(
      'text-5xl font-bold retro-text-glow text-red-500 uppercase tracking-wider',
    );
    expect(screen.getByText('💀 Total Party Kill 💀')).toBeTruthy();
    expect(screen.getByText('All Team Members Down!').className).toContain('text-2xl font-bold text-red-400');
    expect(screen.getByText('Bug Hydra has proven too powerful...')).toBeTruthy();
    expect(screen.queryByText(/You can still vote/)).toBeNull();
  });

  it('BattleDefeatHeadline fallback without boss', () => {
    render(<BattleDefeatHeadline />);
    expect(screen.getByText('The boss has proven too powerful...')).toBeTruthy();
  });
});
