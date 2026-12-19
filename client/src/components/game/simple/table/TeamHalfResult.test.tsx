import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import { computeTeamStatuses } from '@shared/teamConsensus';
import { TeamHalfResult } from './TeamHalfResult';
import {
  useFinalizePicks,
  getValidPicks,
  buildFinalizePayload,
  selectTeamStatuses,
} from './finalizePicksStore';

const mk = (team: string, votes: any[]) => votes.map((v) => ({ team, currentScore: v }));

function renderHalf(votes: any[], opts: { canFinalize?: boolean; settings?: any; team?: any } = {}) {
  const team = opts.team ?? 'developers';
  const statuses = computeTeamStatuses(mk(team, votes));
  return render(
    <TeamHalfResult
      team={team}
      statuses={statuses}
      votes={votes}
      settings={opts.settings}
      canFinalize={!!opts.canFinalize}
      ticketId="t1"
    />,
  );
}

beforeEach(() => useFinalizePicks.setState({ ticketId: null, picks: {} }));

describe('TeamHalfResult', () => {
  it('split shows spread and nearest', () => {
    renderHalf([5, 5, 5, 8]);
    expect(screen.getByText('5 ×3, 8 ×1')).toBeTruthy();
    expect(screen.getByText(/Nearest:/)).toBeTruthy();
    // Median of 5,5,5,8 is 5 (D-18), so the accent figure is 5.
    expect(screen.getByText('5').className).toContain('text-[#ffd700]');
    expect(screen.getByTestId('team-result-developers').className).toContain('border-gray-600');
  });

  it('agreed single vote is consensus with no finalize', () => {
    renderHalf([8], { canFinalize: true });
    expect(screen.getByText(/✅ Consensus:/)).toBeTruthy();
    expect(screen.getByTestId('team-result-developers').className).toContain('border-green-400');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('unsure shows no estimate and disabled finalize until a card is picked', () => {
    renderHalf(['?', 'break'], { canFinalize: true });
    expect(screen.getByText('? ×1, ☕ ×1')).toBeTruthy();
    expect(screen.getByText('No estimate')).toBeTruthy();
    const btn = screen.getByRole('button', { name: 'Finalize' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('');
  });

  it('absent team renders nothing', () => {
    const { container } = render(
      <TeamHalfResult
        team="qa"
        statuses={computeTeamStatuses([])}
        votes={[]}
        canFinalize
        ticketId="t1"
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('host picks, sees Picked, and can change', () => {
    renderHalf([5, 5, 5, 8], { canFinalize: true });
    expect(screen.getByRole('button', { name: 'Finalize 5' })).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Finalize 8' }));
    expect(useFinalizePicks.getState().picks).toEqual({ developers: 8 });
    expect(screen.getByText('Picked: 8')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(useFinalizePicks.getState().picks).toEqual({});
    expect(screen.getByRole('button', { name: /Finalize/ })).toBeTruthy();
  });

  it('non-host has no controls', () => {
    renderHalf([5, 8]);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('tshirt split shows sizes and finalizes the mapped points', () => {
    renderHalf([3, 8, 8], { canFinalize: true, settings: { scaleType: 'tshirt' } });
    expect(screen.getByText('S ×1, L ×2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Finalize L' }));
    expect(useFinalizePicks.getState().picks).toEqual({ developers: 8 });
  });

  it('controls are 44px tall', () => {
    renderHalf([5, 8], { canFinalize: true });
    expect(screen.getByRole('combobox').className).toContain('min-h-[44px]');
    expect(screen.getByRole('button').className).toContain('min-h-[44px]');
  });
});

describe('finalizePicksStore', () => {
  it('setPick for a new ticket resets stale picks', () => {
    const s = useFinalizePicks.getState();
    s.setPick('t1', 'developers', 5);
    useFinalizePicks.getState().setPick('t2', 'qa', 3);
    expect(useFinalizePicks.getState()).toMatchObject({ ticketId: 't2', picks: { qa: 3 } });
  });

  it('getValidPicks and payload keep only voted/deck teams with deck values', () => {
    const statuses = computeTeamStatuses([...mk('developers', [5, 8]), ...mk('qa', [3])]);
    const valid = getValidPicks(statuses, { developers: 5, qa: 3 }, [1, 3, 5, 8]);
    expect(valid).toEqual({ developers: 5 });
    expect(buildFinalizePayload(statuses, valid)).toEqual({ developers: 5 });
    expect(getValidPicks(statuses, { developers: 99 }, [1, 5])).toEqual({});
  });

  it('selectTeamStatuses prefers published statuses for the current ticket', () => {
    const published = computeTeamStatuses(mk('qa', [2]));
    const lobby: any = {
      currentTicket: { id: 't1' },
      discussionStatus: { ticketId: 't1', teamStatuses: published },
      teams: { developers: [], qa: [] },
      players: [],
    };
    expect(selectTeamStatuses(lobby)).toBe(published);
    lobby.discussionStatus.ticketId = 'old';
    expect(selectTeamStatuses(lobby).qa.status).toBe('absent');
  });
});
