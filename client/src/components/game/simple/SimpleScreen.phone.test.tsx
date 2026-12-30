/** The one branch between desktop and phone, and what survives crossing it (Phase 67). */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOBILE_QUERY } from '@/hooks/use-is-mobile';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { SimpleScreen } from './SimpleScreen';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), info: vi.fn() } }));
vi.mock('@/components/game/SpriteRenderer', () => ({ SpriteRenderer: () => null }));
vi.mock('@/components/ui/MusicControls', () => ({ MusicControls: () => null }));

const listeners = new Set<() => void>();
let phone = true;
const query = (media: string) => ({
  media,
  get matches() { return media === MOBILE_QUERY ? phone : media.includes('prefers-reduced-motion'); },
  addEventListener: (_: string, fn: () => void) => listeners.add(fn),
  removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  addListener: () => {},
  removeListener: () => {},
});
const cross = (to: 'phone' | 'desktop') =>
  act(() => {
    phone = to === 'phone';
    listeners.forEach((fn) => fn());
  });

type P = Record<string, any>;
const emit = vi.fn();
let lobby: P;
const change = (patch: P) =>
  act(() => {
    lobby = { ...lobby, ...patch };
    useGameState.setState({ currentLobby: lobby as any });
  });

beforeEach(() => {
  phone = true;
  listeners.clear();
  emit.mockClear();
  vi.stubGlobal('matchMedia', query);
  const me = { id: 'me', name: 'Me', avatar: 'wizard', team: 'developers', seatIndex: 0, hasSubmittedScore: false };
  lobby = {
    id: 'L1',
    hostId: 'me',
    coHostIds: [],
    gameMode: 'simple',
    gamePhase: 'battle',
    offlinePlayerIds: [],
    players: [me, { id: 'mia', name: 'Mia', avatar: 'rogue', team: 'qa', seatIndex: 0, hasSubmittedScore: false }],
    tickets: [{ id: 't1', title: 'T-1' }],
    currentTicket: { id: 't1', title: 'T-1' },
    estimationSettings: { scaleType: 'fibonacci' },
  };
  useGameState.setState({ currentPlayer: me as any, currentLobby: lobby as any });
  useWebSocket.setState({ emit, isConnected: true } as any);
});
afterEach(() => vi.unstubAllGlobals());

const card = (option: number) => document.querySelector<HTMLElement>(`[data-option="${option}"]`)!;
/** `Cast Vote` on the phone, `Cast vote` on desktop. */
const confirm = () => screen.getByRole('button', { name: /^(cast|change) vote$/i });

describe('SimpleScreen on a phone and on desktop', () => {
  it('mounts one of them', () => {
    render(<SimpleScreen />);
    expect(screen.getByTestId('phone-table')).toBeTruthy();
    expect(screen.queryByTestId('simple-table')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Host controls' })).toBeNull();
    cross('desktop');
    expect(screen.queryByTestId('phone-table')).toBeNull();
    expect(screen.getByTestId('simple-table')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Host controls' })).toBeTruthy();
  });

  it.each([['phone', 'desktop'], ['desktop', 'phone']] as const)(
    'a card picked on %s is still picked on %s, and is what gets sent',
    (from, to) => {
      phone = from === 'phone';
      render(<SimpleScreen />);
      fireEvent.click(card(8));
      cross(to);
      expect(card(8)).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(confirm());
      expect(emit.mock.calls.filter(([name]) => name === 'submit_score')).toEqual([['submit_score', { score: 8 }]]);
    },
  );

  it('your vote is still known on the other side', () => {
    phone = false;
    render(<SimpleScreen />);
    fireEvent.click(card(8));
    fireEvent.click(confirm());
    change({ players: lobby.players.map((p: P) => (p.id === 'me' ? { ...p, hasSubmittedScore: true } : p)) });
    cross('phone');
    expect(screen.getByTestId('voted-line').textContent).toContain('You voted 8');
    cross('desktop');
    expect(card(8)).toHaveAttribute('data-voted', 'true');
  });

  it('someone who was there in battle did not join late', () => {
    render(<SimpleScreen />);
    change({ gamePhase: 'discussion' });
    cross('desktop');
    expect(screen.queryByText(/You joined during this ticket/)).toBeNull();
    cross('phone');
    expect(screen.queryByText('Vote from next ticket')).toBeNull();
    expect(screen.getByTestId('change-vote')).toBeTruthy();
  });

  it('keeps the connected pill quiet on both', () => {
    const { unmount } = render(<SimpleScreen />);
    expect(document.documentElement.dataset.connectionPill).toBe('quiet');
    cross('desktop');
    expect(document.documentElement.dataset.connectionPill).toBe('quiet');
    unmount();
    expect(document.documentElement.dataset.connectionPill).toBeUndefined();
  });
});
