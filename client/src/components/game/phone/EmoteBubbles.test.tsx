import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBattleEmotes } from '@/lib/hooks/useBattleEmotes';
import { useGameState } from '@/lib/stores/useGameState';
import { EmoteBubbles } from './EmoteBubbles';
import { createPhoneArena, PhoneArenaContext, type PhoneArena } from './phoneArena';

const socket = vi.hoisted(() => {
  let listener: ((data: unknown) => void) | null = null;
  return {
    on: (_event: string, fn: (data: unknown) => void) => {
      listener = fn;
    },
    off: () => {
      listener = null;
    },
    fire: (data: unknown) => listener?.(data),
  };
});
vi.mock('@/lib/stores/useWebSocket', () => {
  const state = { emit: vi.fn(), socket };
  const useWebSocket = (select: (s: typeof state) => unknown) => select(state);
  useWebSocket.getState = () => state;
  return { useWebSocket };
});

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

/* A 375x667 screen with the header ending at 88; every bubble measures 160x40. */
const WIDTH = 160;
const HEIGHT = 40;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.className === 'pb-emotes') return rect(0, 0, 375, 667);
    if (this.className === 'pb-header') return rect(0, 0, 375, 88);
    if (this.dataset.box) return rect(...(JSON.parse(this.dataset.box) as [number, number, number, number]));
    return rect(0, 0, WIDTH, HEIGHT);
  });
  useGameState.setState({
    currentPlayer: { id: 'p0', name: 'Me' } as any,
    currentLobby: {
      id: 'L1',
      players: ['p0', 'p1', 'p2'].map((id, i) => ({ id, name: ['Me', 'Mia', 'Noor'][i] })),
    } as any,
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function place(left: number) {
  const element = document.createElement('div');
  element.dataset.box = JSON.stringify([left, 400, 44, 64]);
  return element;
}

function Battle() {
  const { emotes } = useBattleEmotes({ getOwnPosition: () => ({ x: 0, y: 0 }) });
  return <EmoteBubbles emotes={emotes} />;
}

function show(heroes: Record<string, number> = {}) {
  const arena: PhoneArena = createPhoneArena(() => {});
  Object.entries(heroes).forEach(([id, left]) => arena.registerHero(id, place(left)));
  render(
    <PhoneArenaContext.Provider value={arena}>
      <div className="phone-battle">
        <div className="pb-header" />
        <Battle />
      </div>
    </PhoneArenaContext.Provider>,
  );
  return arena;
}

const say = (playerId: string, message = 'Hi') =>
  act(() => {
    socket.fire({ playerId, message, x: 0, y: 0 });
    vi.advanceTimersByTime(1);
  });
const spots = () =>
  screen.getAllByTestId('emote-bubble').map(b => [parseFloat(b.style.left), parseFloat(b.style.top)]);

describe('EmoteBubbles', () => {
  it('sits above its hero and stays inside the left and right edges', () => {
    show({ p1: 0, p2: 331 });
    say('p1');
    say('p2');
    // Hero centre y 432, so the bubble ends 36px above it.
    expect(spots()).toEqual([[4, 356], [211, 356]]);
    expect(screen.getAllByTestId('emote-bubble')[0].querySelector<HTMLElement>('.pb-emote-name')!.hidden).toBe(true);
  });

  it('shows the name above the +N button when the hero is not shown', () => {
    const arena = show();
    arena.registerOverflow(place(200));
    say('p1');
    expect(spots()).toEqual([[142, 356]]);
    const name = screen.getByTestId('emote-bubble').querySelector<HTMLElement>('.pb-emote-name')!;
    expect(name.hidden).toBe(false);
    expect(name.textContent).toBe('Mia: ');
  });

  it('moves the later of two bubbles up by its height', () => {
    show({ p1: 100, p2: 144 });
    say('p1');
    say('p2');
    expect(spots()[1][1]).toBe(356 - HEIGHT - 2);
  });

  it('never goes above the header', () => {
    const arena = show();
    const high = document.createElement('div');
    high.dataset.box = JSON.stringify([100, 90, 44, 44]);
    arena.registerHero('p1', high);
    arena.registerHero('p2', high);
    say('p1');
    say('p2');
    expect(spots().map(([, top]) => top)).toEqual([88, 130]);
  });

  it('draws a 100 character message as text', () => {
    const message = '<b>x</b>'.padEnd(100, 'a');
    show({ p1: 100 });
    say('p1', message);
    const bubble = screen.getByTestId('emote-bubble');
    expect(bubble.textContent).toContain(message);
    expect(bubble.querySelector('b')).toBeNull();
    expect(bubble.hasAttribute('data-over-boss')).toBe(true);
  });

  it('is removed after 3.5 seconds', () => {
    show({ p1: 100 });
    say('p1');
    act(() => {
      vi.advanceTimersByTime(3400);
    });
    expect(screen.queryByTestId('emote-bubble')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(screen.queryByTestId('emote-bubble')).toBeNull();
  });
});
