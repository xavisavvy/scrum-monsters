import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { PlayerActionConfirm } from './PlayerActionConfirm';
import { usePlayerActions, type PlayerActions, type PlayerQuestion } from './usePlayerActions';

const mockEmit = vi.fn();
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: () => ({ emit: mockEmit }),
}));

const toastInfo = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { info: toastInfo } }));

const ignoreTapsBriefly = vi.hoisted(() => vi.fn());
vi.mock('@/lib/utils/ignoreTaps', () => ({ ignoreTapsBriefly }));

let mockIsMobile = false;
vi.mock('@/hooks/use-is-mobile', () => ({ useIsMobile: () => mockIsMobile }));

const bea = { id: 'bea', name: 'Bea' };
const onClose = vi.fn();

function seed({
  viewer = 'host',
  offline = ['bea'],
  coHosts = [] as string[],
  phase = 'lobby',
  ids = ['host', 'c1', 'bea'],
  extra = {} as Record<string, unknown>,
} = {}) {
  useGameState.setState({
    currentPlayer: { id: viewer, name: viewer } as any,
    currentLobby: {
      id: 'l',
      hostId: 'host',
      gameMode: 'battle',
      gamePhase: phase,
      coHostIds: coHosts,
      offlinePlayerIds: offline,
      players: ids.map((id) => ({ id, name: id })),
      ...extra,
    } as any,
  });
}

/** Holds the question like a real caller, and passes a new onClose every render. */
function Asker({ first }: { first: PlayerQuestion }) {
  const [question, setQuestion] = useState<PlayerQuestion | null>(first);
  return (
    <PlayerActionConfirm
      player={bea}
      question={question}
      onClose={() => {
        onClose();
        setQuestion(null);
      }}
    />
  );
}

const ask = (first: PlayerQuestion) => render(<Asker first={first} />);
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

const QUESTIONS = [
  {
    question: 'transfer_host',
    title: 'Make Bea the host?',
    body: 'Bea becomes the host and you become a regular player. Only the host can hand off the role or manage co-hosts.',
    action: 'Make host',
  },
  {
    question: 'remove_co_host',
    title: 'Remove Bea as co-host?',
    body: 'They will lose the host controls they were given. They stay in the game.',
    action: 'Remove co-host',
  },
  {
    question: 'remove_player',
    title: 'Remove Bea?',
    body: 'They can rejoin with the invite link or code. Their votes and any co-host role are not kept.',
    action: 'Remove player',
  },
] as const;

beforeEach(() => {
  vi.clearAllMocks();
  mockIsMobile = false;
  seed();
});

describe('PlayerActionConfirm', () => {
  it('shows nothing without a question', () => {
    render(<PlayerActionConfirm player={bea} question={null} onClose={onClose} />);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each(QUESTIONS)('$question: wording, and the action sends once and closes once', (q) => {
    ask(q.question);
    expect(screen.getByRole('heading').textContent).toBe(q.title);
    expect(screen.getByText(q.body)).toBeTruthy();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Cancel', q.action]);
    press(q.action);
    expect(mockEmit.mock.calls).toEqual([[q.question, { targetPlayerId: 'bea' }]]);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it.each(QUESTIONS)('$question: Cancel and Escape send nothing and close once', ({ question }) => {
    const view = ask(question);
    press('Cancel');
    expect(onClose).toHaveBeenCalledTimes(1);
    view.unmount();
    ask(question);
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it('closes a remove question with one toast when the player comes back', () => {
    render(
      <StrictMode>
        <Asker first="remove_player" />
      </StrictMode>,
    );
    act(() => seed({ offline: [] }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(toastInfo.mock.calls).toEqual([
      ['Bea is back online.', { id: 'game-error-target_online' }],
    ]);
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it.each([
    { why: 'the player has left', next: { ids: ['host', 'c1'], offline: [] } },
    { why: 'the viewer loses the role', next: { coHosts: [] } },
    { why: 'the fight starts', next: { coHosts: ['c1'], phase: 'battle' } },
  ])('closes a remove question without a toast when $why', ({ next }) => {
    seed({ viewer: 'c1', coHosts: ['c1'] });
    ask('remove_player');
    act(() => seed({ viewer: 'c1', ...next }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(toastInfo).not.toHaveBeenCalled();
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it.each(['transfer_host', 'remove_co_host'] as const)(
    '%s stays open when the player goes offline and comes back',
    (question) => {
      seed({ offline: [], coHosts: ['bea'] });
      ask(question);
      act(() => seed({ coHosts: ['bea'] }));
      expect(screen.getByRole('alertdialog')).toBeTruthy();
      act(() => seed({ offline: [], coHosts: ['bea'] }));
      expect(screen.getByRole('alertdialog')).toBeTruthy();
      expect(onClose).not.toHaveBeenCalled();
      expect(toastInfo).not.toHaveBeenCalled();
    },
  );

  it.each(QUESTIONS)('$question: keeps its text while it fades out, and sends no second time', (q) => {
    // happy-dom runs no animations. Give the dialog one, so it stays while closing.
    const real = window.getComputedStyle.bind(window);
    const styles = vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
      const style = real(el, pseudo);
      return el.hasAttribute('data-state')
        ? new Proxy(style, {
            get: (target, key) =>
              key === 'animationName' ? el.getAttribute('data-state') : Reflect.get(target, key),
          })
        : style;
    });
    try {
      ask(q.question);
      const dialog = screen.getByRole('alertdialog');
      const action = screen.getByRole('button', { name: q.action });
      fireEvent.click(action);
      expect(dialog.getAttribute('data-state')).toBe('closed');
      expect(dialog.isConnected).toBe(true);
      expect(dialog.textContent).toBe(`${q.title}${q.body}Cancel${q.action}`);
      fireEvent.click(action);
      expect(mockEmit).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      styles.mockRestore();
    }
  });

  it.each([
    { button: 'Remove player', mobile: true, times: 1 },
    { button: 'Cancel', mobile: true, times: 1 },
    { button: 'Remove player', mobile: false, times: 0 },
    { button: 'Cancel', mobile: false, times: 0 },
  ])('$button guards against a double tap on phones only (phone: $mobile)', ({ button, mobile, times }) => {
    mockIsMobile = mobile;
    ask('remove_player');
    press(button);
    expect(ignoreTapsBriefly).toHaveBeenCalledTimes(times);
  });
});

describe('usePlayerActions', () => {
  let actions: PlayerActions;
  let renders = 0;
  function Probe({ id }: { id: string }) {
    actions = usePlayerActions(id);
    renders++;
    return null;
  }

  it('offers nothing on the viewer themselves, not even to the host', () => {
    seed({ offline: ['host'] });
    render(<Probe id="host" />);
    expect(actions).toMatchObject({ isSelf: true, canManage: false, canRemove: false });
  });

  it('does not render the caller for a boss or vote update', () => {
    render(<Probe id="bea" />);
    expect(actions).toMatchObject({ isSelf: false, canManage: true, canRemove: true, backOnline: false });
    renders = 0;
    act(() => seed({ extra: { boss: { currentHealth: 1 } } }));
    expect(renders).toBe(0);
  });
});
