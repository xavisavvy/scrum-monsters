import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useVoteSubmission } from '@/lib/hooks/useVoteSubmission';
import { useQuality } from '@/lib/settings/qualitySettings';
import { useGameState } from '@/lib/stores/useGameState';
import { createPhoneArena, PhoneArenaContext, type PhoneVote } from './phoneArena';
import { VotePanel } from './VotePanel';

const emit = vi.hoisted(() => vi.fn());
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector: (s: unknown) => unknown) => selector({ emit }),
}));

const openDetails = vi.fn();
const arena = createPhoneArena(openDetails);

function seed({ team = 'developers', voted = false, scaleType = 'fibonacci', timer = true, secondsLeft = 120 } = {}) {
  const me = { id: 'p1', name: 'Me', team, avatar: 'wizard', hasSubmittedScore: voted };
  const other = { id: 'p2', name: 'Other', team: 'qa', avatar: 'paladin', hasSubmittedScore: true };
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: {
      id: 'L1',
      gamePhase: 'battle',
      players: [me, other],
      currentTicket: { id: 't1', title: 'Add login page', description: 'd' },
      estimationSettings: { scaleType },
      timerSettings: { enabled: timer },
      currentTimer: { isActive: timer, startedAt: Date.now(), durationMs: secondsLeft * 1000 },
    } as any,
  });
}

function Harness() {
  const vote = useVoteSubmission({ toast: false });
  return <VotePanel vote={vote} />;
}

const renderPanel = (panel = <Harness />) =>
  render(<PhoneArenaContext.Provider value={arena}>{panel}</PhoneArenaContext.Provider>);

const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const buttons = () => screen.getAllByTestId('vote-button');
const countdown = () => screen.queryByTestId('vote-countdown');

beforeEach(() => {
  vi.useFakeTimers();
  emit.mockClear();
  openDetails.mockClear();
  useQuality.setState({ animations: 'full' });
});
afterEach(() => vi.useRealTimers());

describe('VotePanel', () => {
  it.each([
    ['fibonacci', 10],
    ['doubling', 10],
    ['tshirt', 6],
  ])('%s: a group named Your estimate with %i buttons', (scaleType, count) => {
    seed({ scaleType });
    renderPanel();
    const group = screen.getByRole('group', { name: 'Your estimate' });
    expect(within(group).getAllByTestId('vote-button')).toHaveLength(count);
    expect(group.getAttribute('data-hint-target')).toBe('vote-cards');
    expect(screen.getByRole('button', { name: 'Not sure' }).textContent).toBe('?');
  });

  it('puts the points under a T-shirt size', () => {
    seed({ scaleType: 'tshirt' });
    renderPanel();
    expect(buttons()[2].firstChild?.textContent).toBe('M');
    expect(buttons()[2].lastElementChild?.textContent).toMatch(/^\d+pt$/);
  });

  it('keeps Submit disabled until a value is picked, then sends it', () => {
    seed();
    renderPanel();
    const submit = screen.getByTestId('vote-submit') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(submit.textContent).toBe('Pick a value');
    expect(submit.getAttribute('data-hint-target')).toBe('vote-submit');
    expect(submit.className).toContain('phone-primary');

    const five = screen.getByRole('button', { name: '5' });
    fireEvent.click(five);
    expect(five.getAttribute('aria-pressed')).toBe('true');
    expect(buttons().filter(b => b.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
    expect(submit.textContent).toBe('Submit: 5');
    fireEvent.click(submit);
    expect(emit).toHaveBeenCalledWith('submit_score', { score: 5 });
  });

  it('shows the ticket and the votes in, and opens the details', () => {
    seed();
    renderPanel();
    const row = screen.getByTestId('ticket-row');
    expect(row.textContent).toBe('Add login page1/2');
    fireEvent.click(row);
    expect(openDetails).toHaveBeenCalledTimes(1);
  });
});

describe('VotePanel countdown', () => {
  it('starts under 30 seconds and is read once', () => {
    seed({ secondsLeft: 30 });
    renderPanel();
    const status = screen.getByRole('status');
    expect(countdown()).toBeNull();
    expect(status.textContent).toBe('');

    tick(1000);
    expect(countdown()?.textContent).toBe('0:29');
    expect(countdown()?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByRole('button', { name: 'Add login page' })).toBeTruthy();

    const added: unknown[] = [];
    const observer = new MutationObserver(records => added.push(...records));
    observer.observe(status, { childList: true, characterData: true, subtree: true });
    expect(status.textContent).toBe('30 seconds left to vote');
    tick(5000);
    expect(countdown()?.textContent).toBe('0:24');
    expect(screen.getAllByText('30 seconds left to vote')).toEqual([status]);
    expect(added.concat(observer.takeRecords())).toHaveLength(0);
    observer.disconnect();
  });

  it.each([
    ['after voting', { voted: true }],
    ['for a spectator', { team: 'spectators' }],
    ['with the timer off', { timer: false }],
  ])('is absent %s', (_name, options) => {
    seed({ ...options, secondsLeft: 20 });
    renderPanel();
    tick(1000);
    expect(countdown()).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('pulses only with full animations', () => {
    seed({ secondsLeft: 20 });
    renderPanel();
    expect(countdown()?.className).toContain('pv-pulse');
    act(() => useQuality.setState({ animations: 'reduced' }));
    expect(countdown()?.className).not.toContain('pv-pulse');
  });

  it('a tick does not render the vote buttons again', () => {
    seed({ secondsLeft: 20 });
    let labelReads = 0;
    const vote = {
      options: [{ value: 5, get label() { labelReads++; return '5'; } }],
      selected: null,
      select: vi.fn(),
      submit: vi.fn(),
      submitted: false,
      submittedLabel: null,
      teams: { all: { voted: 0, total: 1 } },
      waitingFor: 1,
    } as unknown as PhoneVote;
    renderPanel(<VotePanel vote={vote} />);
    const before = labelReads;
    expect(before).toBeGreaterThan(0);
    tick(3000);
    expect(countdown()?.textContent).toBe('0:17');
    expect(labelReads).toBe(before);
  });
});
