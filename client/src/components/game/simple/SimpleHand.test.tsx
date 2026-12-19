import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { SimpleHand } from './SimpleHand';

const mockEmit = vi.fn();
let connected = true;
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector?: (s: unknown) => unknown) => {
    const state = { emit: mockEmit, isConnected: connected };
    return selector ? selector(state) : state;
  },
}));
const toastError = vi.fn();
vi.mock('sonner', () => ({ toast: { error: (...a: unknown[]) => toastError(...a), success: vi.fn() } }));

interface SeedOpts {
  phase?: string;
  team?: string;
  voted?: boolean;
  score?: unknown;
  scale?: string;
  ticketId?: string;
}

function seed(o: SeedOpts = {}) {
  const me = {
    id: 'p1', name: 'Me', team: o.team ?? 'developers', avatar: 'wizard',
    hasSubmittedScore: o.voted ?? false, currentScore: o.score,
  };
  useGameState.setState({
    currentPlayer: me as any,
    currentLobby: {
      id: 'L1',
      gamePhase: o.phase ?? 'battle',
      hostId: 'p1',
      coHostIds: [],
      players: [me],
      tickets: [],
      estimationSettings: o.scale ? { scaleType: o.scale } : undefined,
      currentTicket: { id: o.ticketId ?? 't1', title: 'T-1', description: 'd' },
    } as any,
  });
}

const card = (name: string | RegExp) => screen.getByRole('button', { name });
const confirmBtn = () => screen.getByRole('button', { name: /Cast vote|Change vote/ }) as HTMLButtonElement;

beforeEach(() => {
  mockEmit.mockClear();
  toastError.mockClear();
  connected = true;
});
afterEach(cleanup);

describe('SimpleHand', () => {
  it('renders scale cards, ?, and the break card in order', () => {
    seed();
    render(<SimpleHand />);
    const group = screen.getByRole('group', { name: 'Your cards' });
    expect(group.className).toContain('score-hand');
    const texts = Array.from(group.querySelectorAll('button')).map((b) => b.textContent);
    expect(texts).toEqual(['1', '2', '3', '5', '8', '13', '21', '34', '55', '?', '☕']);
    const brk = card('Need a break');
    expect(brk.getAttribute('title')).toBe('Need a break');
    expect(confirmBtn().textContent).toBe('Cast vote');
    expect(confirmBtn().disabled).toBe(true);
  });

  it('cards carry class and a bounded fan rotation', () => {
    seed();
    render(<SimpleHand />);
    const cards = screen.getByRole('group').querySelectorAll('button');
    cards.forEach((c) => {
      expect(c.className).toContain('score-hand-card');
      const deg = parseFloat((c as HTMLElement).style.getPropertyValue('--fan-rotate'));
      expect(deg).toBeGreaterThanOrEqual(-12);
      expect(deg).toBeLessThanOrEqual(12);
    });
  });

  it('casts, stays open, then changes the vote', () => {
    seed();
    render(<SimpleHand />);
    fireEvent.click(card('5'));
    fireEvent.click(confirmBtn());
    expect(mockEmit).toHaveBeenCalledWith('submit_score', { score: 5 });
    expect(card('5').getAttribute('aria-pressed')).toBe('true');
    expect(card('5').hasAttribute('data-voted')).toBe(true);
    expect(confirmBtn().textContent).toBe('Change vote');
    expect(confirmBtn().disabled).toBe(true);
    fireEvent.click(card('8'));
    expect(confirmBtn().disabled).toBe(false);
    fireEvent.click(confirmBtn());
    expect(mockEmit).toHaveBeenCalledTimes(2);
    expect(mockEmit).toHaveBeenLastCalledWith('submit_score', { score: 8 });
  });

  it('sends break for the coffee card', () => {
    seed();
    render(<SimpleHand />);
    fireEvent.click(card('Need a break'));
    fireEvent.click(confirmBtn());
    expect(mockEmit).toHaveBeenCalledWith('submit_score', { score: 'break' });
  });

  it('maps a T-shirt pick to points', () => {
    seed({ scale: 'tshirt' });
    render(<SimpleHand />);
    fireEvent.click(card(/^M/));
    fireEvent.click(confirmBtn());
    expect(mockEmit).toHaveBeenCalledWith('submit_score', { score: 5 });
  });

  it('after a reload knows only that the player voted', () => {
    seed({ voted: true });
    render(<SimpleHand />);
    screen.getByRole('group').querySelectorAll('button').forEach((b) => {
      expect(b.getAttribute('aria-pressed')).toBe('false');
    });
    expect(confirmBtn().textContent).toBe('Change vote');
    expect(confirmBtn().disabled).toBe(true);
  });

  it('discussion preselects the revealed card and re-votes with update_discussion_vote', () => {
    seed({ phase: 'discussion', voted: true, score: 8 });
    render(<SimpleHand />);
    expect(card('8').getAttribute('aria-pressed')).toBe('true');
    expect(confirmBtn().textContent).toBe('Change vote');
    expect(confirmBtn().disabled).toBe(true);
    fireEvent.click(card('13'));
    fireEvent.click(confirmBtn());
    expect(mockEmit).toHaveBeenCalledWith('update_discussion_vote', { score: 13 });
    expect(mockEmit).not.toHaveBeenCalledWith('submit_score', expect.anything());
  });

  it('discussion preselects the break card', () => {
    seed({ phase: 'discussion', voted: true, score: 'break' });
    render(<SimpleHand />);
    expect(card('Need a break').getAttribute('aria-pressed')).toBe('true');
  });

  it('is inert outside battle and discussion', () => {
    seed({ phase: 'next_level' });
    render(<SimpleHand />);
    screen.getByRole('group').querySelectorAll('button').forEach((b) => {
      expect(b.getAttribute('aria-disabled')).toBe('true');
    });
    fireEvent.click(card('5'));
    expect(confirmBtn().disabled).toBe(true);
  });

  it('renders nothing for a spectator', () => {
    seed({ team: 'spectators' });
    const { container } = render(<SimpleHand />);
    expect(container.innerHTML).toBe('');
  });

  it('resets on a new ticket', () => {
    seed();
    render(<SimpleHand />);
    fireEvent.click(card('5'));
    fireEvent.click(confirmBtn());
    expect(confirmBtn().textContent).toBe('Change vote');
    seed({ ticketId: 't2' });
    // seed replaces the lobby; hasSubmittedScore false again
    cleanup();
    render(<SimpleHand />);
    expect(confirmBtn().textContent).toBe('Cast vote');
  });

  it('resets local state when the ticket id changes while mounted', () => {
    seed();
    const { rerender } = render(<SimpleHand />);
    fireEvent.click(card('5'));
    fireEvent.click(confirmBtn());
    act_seed();
    rerender(<SimpleHand />);
    expect(card('5').getAttribute('aria-pressed')).toBe('false');
    expect(confirmBtn().textContent).toBe('Cast vote');
  });

  it('does not emit and toasts when disconnected', () => {
    connected = false;
    seed();
    render(<SimpleHand />);
    fireEvent.click(card('5'));
    fireEvent.click(confirmBtn());
    expect(mockEmit).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledWith("Couldn't send your vote. Try again.");
  });

  it('arrow keys move focus', () => {
    seed();
    render(<SimpleHand />);
    card('1').focus();
    fireEvent.keyDown(card('1'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(card('2'));
    fireEvent.keyDown(card('2'), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(card('1'));
  });
});

function act_seed() {
  act(() => seed({ ticketId: 't9' }));
}
