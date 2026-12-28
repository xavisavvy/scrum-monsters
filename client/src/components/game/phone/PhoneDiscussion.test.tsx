import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { createPhoneArena, PhoneArenaContext } from './phoneArena';
import { PhoneDiscussion } from './PhoneDiscussion';

const sent = vi.hoisted(() => ({ emit: vi.fn(), socket: { emit: vi.fn() } }));
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector?: (s: unknown) => unknown) => (selector ? selector(sent) : sent),
}));

const openDetails = vi.fn();
const arena = createPhoneArena(openDetails);

type Vote = number | '?';
interface Seed {
  me?: 'developers' | 'qa' | 'spectators';
  host?: boolean;
  devs?: Vote[];
  qa?: Vote[];
  scaleType?: string;
  autoAdvance?: boolean;
}

/** You are p0; devs[0] or qa[0] is your vote. */
function seed({ me = 'developers', host = false, devs = [5, 8], qa = [], scaleType = 'fibonacci', autoAdvance = false }: Seed = {}) {
  const player = (id: string, team: string, score?: Vote) => ({
    id, name: id, team, avatar: 'wizard', currentScore: score,
  });
  const developers = devs.map((v, i) => player(me === 'developers' && i === 0 ? 'p0' : `d${i}`, 'developers', v));
  const testers = qa.map((v, i) => player(me === 'qa' && i === 0 ? 'p0' : `q${i}`, 'qa', v));
  const own = [...developers, ...testers].find(p => p.id === 'p0') ?? player('p0', me);
  useGameState.setState({
    currentPlayer: own as any,
    currentLobby: {
      id: 'L1',
      hostId: host ? 'p0' : 'other',
      gamePhase: 'discussion',
      players: [...developers, ...testers],
      teams: { developers, qa: testers, spectators: me === 'spectators' ? [own] : [] },
      currentTicket: { id: 't1', title: 'Add login page', description: 'd' },
      estimationSettings: { scaleType, autoAdvance },
    } as any,
  });
}

const renderPanel = () =>
  render(
    <PhoneArenaContext.Provider value={arena}>
      <PhoneDiscussion />
    </PhoneArenaContext.Provider>,
  );

const actions = () => screen.queryByTestId('action-row');
const actionButtons = () => [...(actions()?.querySelectorAll('button') ?? [])] as HTMLButtonElement[];
const gold = () => actionButtons().filter(b => b.className.includes('pd-gold')).map(b => b.textContent);
const finalizeButton = () => screen.queryByRole('button', { name: 'Finalize ticket' });
const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;
const list = () => screen.getByTestId('votes-list');

beforeEach(() => {
  sent.emit.mockClear();
  sent.socket.emit.mockClear();
  openDetails.mockClear();
});

describe('PhoneDiscussion actions', () => {
  it('a voter without run_round gets Update Vote only', () => {
    seed();
    renderPanel();
    expect(actionButtons().map(b => b.textContent)).toEqual(['No Change']);
    expect(actionButtons()[0].disabled).toBe(true);
    expect(finalizeButton()).toBeNull();
    expect(list().textContent).not.toContain('Advance Now unlocks');
  });

  it('a voter with run_round gets both and Finalize ticket while not agreed', () => {
    seed({ host: true });
    renderPanel();
    expect(actionButtons().map(b => b.textContent)).toEqual(['No Change', 'Advance Now']);
    expect(actionButtons()[1].disabled).toBe(true);
    expect(gold()).toEqual(['No Change']);
    expect(finalizeButton()).not.toBeNull();
    const hint = screen.getByText('Advance Now unlocks when every team agrees.');
    const heading = document.querySelector('.pd-heading')!;
    expect(heading.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING, 'the votes come first').toBeTruthy();
  });

  it('once all agree, Advance Now is gold, sends, and Finalize leaves', () => {
    seed({ host: true, devs: [5, 5] });
    renderPanel();
    expect(gold()).toEqual(['Advance Now']);
    expect(finalizeButton()).toBeNull();
    fireEvent.click(button('Advance Now'));
    expect(sent.socket.emit).toHaveBeenCalledWith('advancePhaseNow', { lobbyId: 'L1', playerId: 'p0' });
  });

  it('a spectator host gets Advance Now and no vote grid', () => {
    seed({ me: 'spectators', host: true });
    renderPanel();
    expect(actionButtons().map(b => b.textContent)).toEqual(['Advance Now']);
    expect(screen.queryByTestId('vote-button')).toBeNull();
    expect(finalizeButton()).not.toBeNull();
    expect(screen.getByTestId('status-row').textContent).toContain('Spectating');
  });

  it('a spectator without run_round gets neither row nor grid', () => {
    seed({ me: 'spectators' });
    renderPanel();
    expect(actions()).toBeNull();
    expect(screen.queryByTestId('vote-button')).toBeNull();
    expect(finalizeButton()).toBeNull();
  });
});

describe('PhoneDiscussion status', () => {
  it.each<[string, Seed]>([
    ['All teams agree', { devs: [5, 5] }],
    ['No team voting', { devs: [], me: 'spectators' }],
    ['Votes differ', { devs: [5, 8] }],
    ['No agreement yet', { devs: ['?', '?'] }],
  ])('says %s', (text, state) => {
    seed(state);
    renderPanel();
    expect(screen.getByTestId('status-row').firstChild?.textContent).toBe(text);
    expect(screen.getByTestId('status-line').firstChild?.textContent).toBe(text);
  });

  it('shows your vote and opens the ticket details', () => {
    seed();
    renderPanel();
    expect(screen.getByTestId('status-row').textContent).toContain('Your vote 5');
    fireEvent.click(screen.getByTestId('status-row'));
    fireEvent.click(screen.getByTestId('status-line'));
    expect(openDetails).toHaveBeenCalledTimes(2);
  });

  it('tells everyone about auto-advance', () => {
    seed({ devs: [5, 5], autoAdvance: true });
    renderPanel();
    expect(screen.getByText('Consensus Reached! Auto-advancing soon...')).toBeTruthy();
  });
});

describe('PhoneDiscussion votes', () => {
  it('lists each team with its agreement, tally and players sorted by vote', () => {
    seed({ devs: [13, 3], qa: [5, 5] });
    renderPanel();
    expect(screen.getByText('Developers, split')).toBeTruthy();
    expect(screen.getByText('QA Engineers, agreed')).toBeTruthy();
    expect(screen.getAllByTestId('tally-chip').map(c => c.textContent)).toEqual(['3 x1', '13 x1', '5 x2']);
    const rows = screen.getAllByTestId('vote-row');
    expect(rows[0].textContent).toContain('d1');
    expect(rows[1].textContent).toContain('You');
  });

  it('says when there are no votes', () => {
    seed({ me: 'spectators', devs: [] });
    renderPanel();
    expect(within(list()).getByText('No votes submitted yet')).toBeTruthy();
  });

  it("sends a teammate's value picked from a tally chip", () => {
    seed();
    renderPanel();
    fireEvent.click(button('1 vote for 8'));
    fireEvent.click(button('Update Vote'));
    expect(sent.emit).toHaveBeenCalledWith('update_discussion_vote', { score: 8 });
  });

  it('gives a spectator tally chips that are text', () => {
    seed({ me: 'spectators' });
    renderPanel();
    expect(screen.getAllByTestId('tally-chip')[0].tagName).toBe('SPAN');
  });

  it('sends the points of a T-shirt pick', () => {
    seed({ scaleType: 'tshirt', devs: [5, 8] });
    renderPanel();
    const large = screen.getAllByTestId('vote-button').find(b => b.firstChild?.textContent === 'L')!;
    const points = Number(/(\d+)pt/.exec(large.textContent!)![1]);
    fireEvent.click(large);
    fireEvent.click(button('Update Vote'));
    expect(sent.emit).toHaveBeenCalledWith('update_discussion_vote', { score: points });
  });
});

describe('PhoneDiscussion finalize', () => {
  it.each<[string, Seed]>([
    ['a split', { devs: [5, 8] }],
    ['every vote ?', { devs: ['?', '?'] }],
    ['no team taking part', { devs: [], me: 'spectators' }],
  ])('offers Finalize ticket for %s', (_, state) => {
    seed({ host: true, ...state });
    renderPanel();
    fireEvent.click(finalizeButton()!);
    expect(screen.getByRole('dialog', { name: 'Finalize ticket' })).toBeTruthy();
  });

  it('sends the picks from the dialog', () => {
    seed({ host: true });
    renderPanel();
    fireEvent.click(finalizeButton()!);
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.click(dialog.getByRole('button', { name: '8' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Finalize ticket: 8' }));
    expect(sent.socket.emit).toHaveBeenCalledWith('finalize_estimate', { developers: 8 });
  });
});
