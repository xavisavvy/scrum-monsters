import { render, screen } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { SimpleReport } from './SimpleReport';

const me = { id: 'p1', name: 'Me', team: 'developers', avatar: 'wizard', isHost: true };

function seed(summary: Record<string, number> | null) {
  useGameState.setState({
    currentPlayer: me as any,
    sessionSummaries: summary ? ({ p1: summary } as any) : ({} as any),
  });
}

const base = {
  totalVotes: 7,
  consensusCount: 3,
  averageVotingSpeedMs: 4200,
  totalDamageDealt: 999,
  bossesDefeated: 2,
  revives: 1,
  deaths: 1,
  itemsUsed: 5,
};

describe('SimpleReport', () => {
  beforeEach(() => {
    useGameState.setState({ currentPlayer: null, sessionSummaries: {} as any });
  });

  it('renders three estimation tiles and no combat stats', () => {
    seed(base);
    const { container } = render(<SimpleReport />);
    expect(screen.getByText('Session Summary')).toBeTruthy();
    expect(screen.getByText('Votes')).toBeTruthy();
    expect(screen.getByText('7')).toBeTruthy();
    expect(screen.getByText('Consensus')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByText('Avg. vote speed')).toBeTruthy();
    expect(screen.getByText('4.2s')).toBeTruthy();
    const text = container.textContent ?? '';
    for (const word of ['Damage', 'Bosses', 'Revives', 'Deaths', 'Items', '999']) {
      expect(text).not.toContain(word);
    }
  });

  it('formats a real average voting speed', () => {
    seed({ ...base, totalVotes: 4, averageVotingSpeedMs: 12345 });
    render(<SimpleReport />);
    expect(screen.getByText('12.3s')).toBeTruthy();
  });

  it('shows -- with an accessible label when no voting speed was recorded', () => {
    seed({ ...base, totalVotes: 0, averageVotingSpeedMs: 0 });
    const { container } = render(<SimpleReport />);
    const dash = screen.getByLabelText('No voting speed recorded');
    expect(dash.textContent).toBe('--');
    expect(dash.getAttribute('title')).toBe('No voting speed recorded this session');
    expect(container.textContent).not.toContain('0.0s');
    expect(container.textContent).not.toContain('NaN');
  });

  it('shows -- when votes exist but there is no timing sample', () => {
    seed({ ...base, totalVotes: 2, averageVotingSpeedMs: 0 });
    const { container } = render(<SimpleReport />);
    expect(screen.getByLabelText('No voting speed recorded').textContent).toBe('--');
    expect(container.textContent).not.toContain('0.0s');
  });

  it('renders nothing without a summary', () => {
    seed(null);
    const { container } = render(<SimpleReport />);
    expect(container.firstChild).toBeNull();
  });
});
