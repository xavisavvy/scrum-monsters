import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { PhoneHeader } from './PhoneHeader';
import { TicketPanel } from './TicketPanel';

const LONG_TITLE = 'SIMPLE-1 with a title that goes on for far longer than one line of a phone';

function seed({ phase = 'battle', baseUrl, qa = true }: { phase?: string; baseUrl?: string; qa?: boolean } = {}) {
  const player = (id: string, team: string, currentScore: unknown) =>
    ({ id, name: id, team, avatar: 'wizard', hasSubmittedScore: true, currentScore });
  useGameState.setState({
    currentLobby: {
      id: 'L1',
      gamePhase: phase,
      tickets: [
        { id: 't1', title: LONG_TITLE, description: 'First line\nSecond line' },
        ...['t2', 't3', 't4'].map((id) => ({ id, title: id, description: '' })),
      ],
      completedTickets: [],
      currentTicket: { id: 't1', title: LONG_TITLE, description: 'First line\nSecond line' },
      jiraSettings: baseUrl ? { baseUrl } : undefined,
      estimationSettings: { scaleType: 'fibonacci' },
      players: [
        player('d1', 'developers', 55),
        player('d2', 'developers', 55),
        player('d3', 'developers', 89),
        ...(qa ? [player('q1', 'qa', 34)] : []),
        player('s1', 'spectators', undefined),
      ],
    } as any,
  });
}

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PhoneHeader onOpenTicket={() => setOpen(true)} />
      <TicketPanel open={open} onOpenChange={setOpen} />
    </>
  );
}

const settle = () => act(async () => { await vi.runOnlyPendingTimersAsync(); });
const panel = () => screen.queryByTestId('ticket-panel');
function openPanel() {
  render(<Harness />);
  fireEvent.click(screen.getByTestId('ticket-row'));
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  act(() => { vi.runOnlyPendingTimers(); });
  vi.useRealTimers();
});

describe('TicketPanel', () => {
  it('shows the ticket in full', () => {
    seed();
    openPanel();
    expect(screen.getByRole('dialog', { name: 'Ticket 1 of 4' })).toBe(panel());
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe(LONG_TITLE);
    expect(panel()!.textContent).toContain('First line\nSecond line');
  });

  it('links to Jira for a safe address', () => {
    seed({ baseUrl: 'https://jira.example.com/browse/' });
    openPanel();
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe(`https://jira.example.com/browse/${LONG_TITLE}`);
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it.each(['javascript:alert(1)//', undefined])('leaves the title as text for %s', (baseUrl) => {
    seed({ baseUrl });
    openPanel();
    expect(screen.queryByRole('link')).toBeNull();
    expect(panel()!.innerHTML).not.toContain('javascript:');
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe(LONG_TITLE);
  });

  it('shows how each team voted in discussion', () => {
    seed({ phase: 'discussion' });
    openPanel();
    expect(screen.getByTestId('vote-spread-developers').textContent).toBe('Developers 55 ×2, 89 ×1');
    expect(screen.getByTestId('vote-spread-qa').textContent).toBe('QA 34 ×1');
  });

  it('has no line for a team without members', () => {
    seed({ phase: 'discussion', qa: false });
    openPanel();
    expect(screen.queryByTestId('vote-spread-qa')).toBeNull();
  });

  it.each(['battle', 'scoring', 'reveal'])('holds no vote in %s', (phase) => {
    seed({ phase });
    openPanel();
    expect(panel()!.innerHTML).not.toMatch(/55|89|34|×/);
  });

  it('closes when the phase changes and gives the focus back', async () => {
    seed();
    openPanel();
    await settle();
    act(() => seed({ phase: 'reveal' }));
    await settle();
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId('ticket-row'));
  });

  it('gives the focus back when closed by hand, and swallows a second tap', async () => {
    seed();
    openPanel();
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }), { detail: 1 });
    // The second half of a double tap: must not reach what lay under the sheet.
    fireEvent.click(screen.getByTestId('ticket-row'), { detail: 1 });
    await settle();
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId('ticket-row'));
  });
});
