import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import type { CompletedTicket } from '@shared/gameEvents';
import { TicketResultRow } from './TicketResultRow';

function make(over: Partial<CompletedTicket> = {}): CompletedTicket {
  return {
    id: 't1',
    title: 'PROJ-1',
    description: 'Do the thing',
    storyPoints: 8,
    completedAt: '2026-01-01',
    teamBreakdown: {
      developers: { participated: true, consensusScore: 5 },
      qa: { participated: true, consensusScore: 3 },
    },
    ...over,
  };
}

const sumText = () =>
  screen.getByTestId('ticket-sum-line').textContent?.replace(/\s+/g, ' ').trim();

describe('TicketResultRow', () => {
  it('detail variant shows blocks and the sum line', () => {
    render(<TicketResultRow ticket={make()} variant="detail" />);
    const row = screen.getByTestId('ticket-result-row');
    expect(row.getAttribute('data-variant')).toBe('detail');
    expect(screen.getByText('PROJ-1')).toBeTruthy();
    expect(screen.getByText('Do the thing')).toBeTruthy();
    expect(screen.getByText('👨‍💻 Developers')).toBeTruthy();
    expect(screen.getByText('🧪 QA Engineers')).toBeTruthy();
    expect(screen.getAllByText('Story Points').length).toBe(3); // two team captions + sum-line suffix
    expect(sumText()).toBe('Dev 5 + QA 3 = 8 Story Points');
    expect(screen.queryByText(/Final\s*Score/)).toBeNull();
  });

  it('detail: arithmetic line shows both team values and the total (D-11)', () => {
    const t = make({
      storyPoints: 13,
      teamBreakdown: {
        developers: { participated: true, present: true, consensusScore: 5 },
        qa: { participated: true, present: true, consensusScore: 8 },
      },
    });
    render(<TicketResultRow ticket={t} variant="detail" />);
    expect(sumText()).toBe('Dev 5 + QA 8 = 13 Story Points');
  });

  it('detail: absent team has no block and the total is the one team value (D-15, SC-3)', () => {
    const t = make({
      storyPoints: 5,
      teamBreakdown: {
        developers: { participated: true, present: true, consensusScore: 5 },
        qa: { participated: false, present: false },
      },
    });
    render(<TicketResultRow ticket={t} variant="detail" />);
    expect(screen.queryByText('🧪 QA Engineers')).toBeNull();
    expect(screen.getByText('👨‍💻 Developers')).toBeTruthy();
    expect(sumText()).toBe('Total: 5 Story Points');
  });

  it('detail: skipped team keeps N/A and adds nothing (D-12)', () => {
    const t = make({
      storyPoints: 5,
      teamBreakdown: {
        developers: { participated: true, present: true, consensusScore: 5 },
        qa: { participated: false, present: true },
      },
    });
    render(<TicketResultRow ticket={t} variant="detail" />);
    expect(screen.getByText('🧪 QA Engineers')).toBeTruthy();
    expect(sumText()).toBe('Dev 5 + QA N/A = 5 Story Points');
  });

  it('detail: D-16 nobody took part, host picked one value', () => {
    const t = make({
      storyPoints: 5,
      teamBreakdown: {
        developers: { participated: false, present: true },
        qa: { participated: false, present: true },
      },
    });
    render(<TicketResultRow ticket={t} variant="detail" />);
    expect(sumText()).toBe('Dev N/A + QA N/A = 5 Story Points');
  });

  it('compact: absent team has no chip but the total and other chip remain', () => {
    const t = make({
      storyPoints: 5,
      teamBreakdown: {
        developers: { participated: true, present: true, consensusScore: 5 },
        qa: { participated: false, present: false },
      },
    });
    render(<TicketResultRow ticket={t} variant="compact" />);
    expect(screen.queryByText('🧪 QA')).toBeNull();
    expect(screen.getByText('👨‍💻 Dev')).toBeTruthy();
    expect(screen.getByText('5', { selector: '.text-xl' })).toBeTruthy();
  });

  it.each(['detail', 'compact'] as const)('%s: every team absent shows no team blocks and no empty label', (variant) => {
    const t = make({
      storyPoints: 8,
      teamBreakdown: {
        developers: { participated: false, present: false },
        qa: { participated: false, present: false },
      },
    });
    render(<TicketResultRow ticket={t} variant={variant} />);
    expect(screen.queryByText('Team Estimates:')).toBeNull();
    expect(screen.queryByText(/Dev$/)).toBeNull();
    expect(screen.queryByText(/QA/)).toBeNull();
  });

  it('compact variant shows index, totals and chips', () => {
    render(<TicketResultRow ticket={make()} variant="compact" index={2} />);
    expect(screen.getByTestId('ticket-result-row').getAttribute('data-variant')).toBe('compact');
    expect(screen.getByText('#3')).toBeTruthy();
    expect(screen.getByText('Total Story Points')).toBeTruthy();
    expect(screen.getByText('Team Estimates:')).toBeTruthy();
    expect(screen.getByText('👨‍💻 Dev')).toBeTruthy();
    expect(screen.getByText('🧪 QA')).toBeTruthy();
  });

  it.each(['detail', 'compact'] as const)('%s: dash when participated without a score, N/A when not', (variant) => {
    const t = make({
      teamBreakdown: {
        developers: { participated: true },
        qa: { participated: false },
      },
    });
    render(<TicketResultRow ticket={t} variant={variant} />);
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('N/A').length).toBeGreaterThanOrEqual(1);
  });

  it('links the title for an https Jira base URL', () => {
    render(<TicketResultRow ticket={make()} variant="detail" jiraBaseUrl="https://jira.example.com/browse/" />);
    const a = screen.getByRole('link');
    expect(a.getAttribute('href')).toBe('https://jira.example.com/browse/PROJ-1');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('does not link a javascript: base URL', () => {
    render(<TicketResultRow ticket={make()} variant="compact" jiraBaseUrl="javascript:alert(1)//" />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('PROJ-1')).toBeTruthy();
  });

  it('does not link when no base URL', () => {
    render(<TicketResultRow ticket={make()} variant="detail" />);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('renders hostile titles as text', () => {
    const title = '<img src=x onerror=alert(1)>';
    const { container } = render(<TicketResultRow ticket={make({ title })} variant="detail" />);
    expect(screen.getByText(title)).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();
  });
});
