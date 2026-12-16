import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { TeamFinalizePanel } from './TeamFinalizePanel';
import type { TeamAgreement, TeamStatuses } from '@shared/teamConsensus';

const agreed = (v: number): TeamAgreement => ({ status: 'agreed', value: v, votedValues: [v] });
const split = (...v: number[]): TeamAgreement => ({ status: 'split', votedValues: v });
const unsure: TeamAgreement = { status: 'unsure', votedValues: [] };
const skipped: TeamAgreement = { status: 'skipped', votedValues: [] };
const absent: TeamAgreement = { status: 'absent', votedValues: [] };
const st = (developers: TeamAgreement, qa: TeamAgreement): TeamStatuses => ({ developers, qa });

const finalizeBtn = () => screen.getByRole('button', { name: /Finalize ticket|Pick a value for each team/ });
const row = (t: string) => screen.getByTestId(`finalize-row-${t}`);
const click = (r: string, name: string) => fireEvent.click(within(row(r)).getByRole('button', { name }));

describe('TeamFinalizePanel', () => {
  it('prod example: locked dev, split QA', () => {
    const onFinalize = vi.fn();
    render(<TeamFinalizePanel statuses={st(agreed(3), split(5, 8))} onFinalize={onFinalize} />);
    expect(within(row('developers')).getByText('Agreed: 3')).toBeTruthy();
    expect(within(row('developers')).queryAllByRole('button')).toHaveLength(0);
    expect(within(row('qa')).getAllByRole('button').map((b) => b.textContent)).toEqual(['5', '8']);
    expect(finalizeBtn().textContent).toBe('Pick a value for each team');
    expect((finalizeBtn() as HTMLButtonElement).disabled).toBe(true);

    click('qa', '5');
    expect(within(row('qa')).getByRole('button', { name: '5' }).getAttribute('aria-pressed')).toBe('true');
    expect(finalizeBtn().textContent).toBe('Finalize ticket: 3 + 5 = 8');
    fireEvent.click(finalizeBtn());
    expect(onFinalize).toHaveBeenCalledTimes(1);
    expect(onFinalize).toHaveBeenCalledWith({ qa: 5 });
  });

  it('both split', () => {
    const onFinalize = vi.fn();
    render(<TeamFinalizePanel statuses={st(split(3, 5), split(5, 8))} onFinalize={onFinalize} />);
    click('developers', '5');
    click('qa', '8');
    expect(finalizeBtn().textContent).toBe('Finalize ticket: 5 + 8 = 13');
    fireEvent.click(finalizeBtn());
    expect(onFinalize).toHaveBeenCalledWith({ developers: 5, qa: 8 });
  });

  it('one-team lobby', () => {
    render(<TeamFinalizePanel statuses={st(split(3, 5), absent)} onFinalize={vi.fn()} />);
    expect(screen.queryByTestId('finalize-row-qa')).toBeNull();
    click('developers', '5');
    expect(finalizeBtn().textContent).toBe('Finalize ticket: 5');
  });

  it('skipped team gets no row when the other participates', () => {
    render(<TeamFinalizePanel statuses={st(skipped, split(5, 8))} onFinalize={vi.fn()} />);
    expect(screen.queryByTestId('finalize-row-developers')).toBeNull();
    click('qa', '8');
    expect(finalizeBtn().textContent).toBe('Finalize ticket: 8');
  });

  it('unsure team offers the deck', () => {
    const onFinalize = vi.fn();
    render(
      <TeamFinalizePanel
        statuses={st(unsure, split(5, 8))}
        estimationSettings={{ scaleType: 'fibonacci' } as any}
        onFinalize={onFinalize}
      />,
    );
    const labels = within(row('developers')).getAllByRole('button').map((b) => b.textContent);
    expect(labels).toContain('5');
    expect(labels).not.toContain('0');
    expect(within(row('developers')).getByText('Everyone voted ?. Pick any value:')).toBeTruthy();
    click('developers', '5');
    click('qa', '8');
    fireEvent.click(finalizeBtn());
    expect(onFinalize).toHaveBeenCalledWith({ developers: 5, qa: 8 });
  });

  it('tshirt deck sends the point value', () => {
    const onFinalize = vi.fn();
    render(
      <TeamFinalizePanel
        statuses={st(unsure, absent)}
        estimationSettings={{ scaleType: 'tshirt' } as any}
        onFinalize={onFinalize}
      />,
    );
    click('developers', 'M (5pt)');
    fireEvent.click(finalizeBtn());
    expect(onFinalize).toHaveBeenCalledWith({ developers: 5 });
  });

  // D-16 / WR-04: nobody voted -> one ticket row, no per-team deck rows.
  it('D-16: nobody voted shows one ticket row and sends storyPoints', () => {
    const onFinalize = vi.fn();
    render(<TeamFinalizePanel statuses={st(skipped, skipped)} onFinalize={onFinalize} />);
    expect(screen.queryByTestId('finalize-row-developers')).toBeNull();
    expect(screen.queryByTestId('finalize-row-qa')).toBeNull();
    const ticket = screen.getByTestId('finalize-row-ticket');
    expect(ticket.getAttribute('aria-label')).toBe('Ticket value');
    expect(within(ticket).getByText('Ticket')).toBeTruthy();
    expect(within(ticket).getByText('No team is taking part in this ticket. Pick one value for the ticket:')).toBeTruthy();
    const btn = () => screen.getByRole('button', { name: /Pick a value for the ticket|Finalize ticket/ }) as HTMLButtonElement;
    expect(btn().textContent).toBe('Pick a value for the ticket');
    expect(btn().disabled).toBe(true);
    fireEvent.click(within(ticket).getByRole('button', { name: '5' }));
    expect(btn().textContent).toBe('Finalize ticket: 5');
    fireEvent.click(btn());
    expect(onFinalize).toHaveBeenCalledTimes(1);
    expect(onFinalize).toHaveBeenCalledWith({ storyPoints: 5 });
  });

  it('D-16: one skipped + one absent shows the same ticket row', () => {
    render(<TeamFinalizePanel statuses={st(skipped, absent)} onFinalize={vi.fn()} />);
    expect(screen.getByTestId('finalize-row-ticket')).toBeTruthy();
    expect(screen.queryByTestId('finalize-row-developers')).toBeNull();
  });

  it('D-16: tshirt deck sends the point value as storyPoints', () => {
    const onFinalize = vi.fn();
    render(
      <TeamFinalizePanel
        statuses={st(skipped, skipped)}
        estimationSettings={{ scaleType: 'tshirt' } as any}
        onFinalize={onFinalize}
      />,
    );
    fireEvent.click(within(screen.getByTestId('finalize-row-ticket')).getByRole('button', { name: 'M (5pt)' }));
    fireEvent.click(screen.getByRole('button', { name: /^Finalize ticket/ }));
    expect(onFinalize).toHaveBeenCalledWith({ storyPoints: 5 });
  });

  it('re-vote: team becomes agreed, stale pick dropped', () => {
    const onFinalize = vi.fn();
    const { rerender } = render(
      <TeamFinalizePanel statuses={st(split(3, 5), split(5, 8))} onFinalize={onFinalize} />,
    );
    click('qa', '5');
    rerender(<TeamFinalizePanel statuses={st(split(3, 5), agreed(8))} onFinalize={onFinalize} />);
    expect(within(row('qa')).getByText('Agreed: 8')).toBeTruthy();
    expect(within(row('qa')).queryAllByRole('button')).toHaveLength(0);
    click('developers', '3');
    expect(finalizeBtn().textContent).toBe('Finalize ticket: 3 + 8 = 11');
    fireEvent.click(finalizeBtn());
    expect(onFinalize).toHaveBeenCalledWith({ developers: 3 });
  });

  it('re-vote: everyone agreed renders nothing', () => {
    const { container, rerender } = render(
      <TeamFinalizePanel statuses={st(split(3, 5), split(5, 8))} onFinalize={vi.fn()} />,
    );
    rerender(<TeamFinalizePanel statuses={st(agreed(3), agreed(8))} onFinalize={vi.fn()} />);
    expect(container.innerHTML).toBe('');
  });

  it('re-vote: picked value no longer voted disables Finalize', () => {
    const { rerender } = render(
      <TeamFinalizePanel statuses={st(agreed(3), split(5, 8))} onFinalize={vi.fn()} />,
    );
    click('qa', '5');
    rerender(<TeamFinalizePanel statuses={st(agreed(3), split(8, 13))} onFinalize={vi.fn()} />);
    for (const b of within(row('qa')).getAllByRole('button')) {
      expect(b.getAttribute('aria-pressed')).toBe('false');
    }
    expect((finalizeBtn() as HTMLButtonElement).disabled).toBe(true);
  });

  it('renders nothing when no team needs a pick', () => {
    const { container } = render(<TeamFinalizePanel statuses={st(agreed(3), absent)} onFinalize={vi.fn()} />);
    expect(container.innerHTML).toBe('');
  });

  // D-16 (gap-closure re-review WR-01): every team absent, e.g. all voters left after the
  // reveal. The host still needs a way to close the ticket, so the single ticket row shows.
  it('shows the single ticket row when every team is absent', () => {
    const r2 = render(<TeamFinalizePanel statuses={st(absent, absent)} onFinalize={vi.fn()} />);
    expect(r2.getByTestId('finalize-row-ticket')).toBeTruthy();
  });
});
