import { render, screen, act, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { BOSS_INTRO_TEXT } from '@shared/bossCopy';
import { BOSS_INTRO_MS } from '@shared/bossTypes';
import { useBossIntro } from '@/lib/stores/useBossIntro';
import { useGameState } from '@/lib/stores/useGameState';
import { BossIntroCard } from './BossIntroCard';
import { RotateDeviceOverlay } from './RotateDeviceOverlay';

// A phone held upright, for the rotate prompt.
vi.mock('@/hooks/use-is-mobile', () => ({ useIsMobile: () => true }));
vi.mock('@/hooks/useOrientation', () => ({ useOrientation: () => true }));

const TEXT = BOSS_INTRO_TEXT.heisenbug!;
const INTRO = { bossId: 'boss-1', sprite: 'heisenbug.png' };

function seed(over: Record<string, unknown> = {}, player: Record<string, unknown> = {}) {
  act(() => {
    useGameState.setState({
      currentLobby: { id: 'ABC123', gameMode: 'battle', gamePhase: 'battle', bossIntro: INTRO, ...over } as any,
      currentPlayer: { id: 'p1', hasSelectedAvatar: true, ...player } as any,
    });
  });
}

const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const card = () => screen.queryByRole('dialog');
const closeButton = () => screen.getByRole('button', { name: 'Close' });
const backdrop = () => document.querySelector('.game-backdrop') as HTMLElement;

function tap(target: Element) {
  fireEvent.pointerDown(target);
  fireEvent.mouseDown(target);
  fireEvent.pointerUp(target);
  fireEvent.mouseUp(target);
  fireEvent.click(target);
}

function press(target: Element, key: string) {
  fireEvent.keyDown(target, { key });
  fireEvent.keyUp(target, { key });
}

/** Opens the card and waits out the 400 ms in which it can't be closed. */
function openArmed() {
  seed();
  const view = render(<BossIntroCard />);
  wait(400);
  return view;
}

beforeEach(() => {
  vi.useFakeTimers();
  useBossIntro.setState({ openBossId: null, sprite: null, dismissed: new Set() });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useGameState.setState({ currentLobby: null, currentPlayer: null } as any);
});

describe('BossIntroCard', () => {
  it('shows the name, the art and the approved text, and nothing else', () => {
    seed();
    render(<BossIntroCard />);
    const dialog = screen.getByRole('dialog', { name: 'Heisenbug' });
    const description = document.getElementById(dialog.getAttribute('aria-describedby')!);
    expect(description?.textContent).toBe(TEXT);
    expect(dialog.textContent).toBe(`Heisenbug${TEXT}Close`);
    const art = dialog.querySelector('img')!;
    expect(art.getAttribute('src')).toBe('/images/bosses/heisenbug.png');
    expect(art.getAttribute('alt')).toBe('');
  });

  it('stays closed for a player who left the page and came back after it ended', () => {
    seed();
    render(<BossIntroCard />).unmount();
    wait(BOSS_INTRO_MS);
    render(<BossIntroCard />);
    expect(card()).toBeNull();
    wait(0);
    expect(useBossIntro.getState().openBossId).toBeNull();
  });

  it('shows only the time left to a player who comes back early', () => {
    seed();
    render(<BossIntroCard />).unmount();
    wait(1000);
    render(<BossIntroCard />);
    wait(BOSS_INTRO_MS - 1001);
    expect(card()).not.toBeNull();
    wait(1);
    expect(card()).toBeNull();
  });

  it('leaves the art box empty when the image fails', () => {
    seed();
    render(<BossIntroCard />);
    const art = screen.getByRole('dialog').querySelector('img')!;
    fireEvent.error(art);
    expect(art.style.visibility).toBe('hidden');
    expect(art.parentElement!.className).toContain('h-48');
  });

  it('closes itself after BOSS_INTRO_MS', () => {
    seed();
    render(<BossIntroCard />);
    wait(BOSS_INTRO_MS - 1);
    expect(card()).not.toBeNull();
    wait(1);
    expect(card()).toBeNull();
  });

  it.each([
    ['a tap on the card', () => tap(screen.getByText(TEXT))],
    ['a tap on the X', () => tap(closeButton())],
    ['a tap on the backdrop', () => tap(backdrop())],
    ['Escape', () => press(closeButton(), 'Escape')],
    ['Enter', () => press(closeButton(), 'Enter')],
    ['Space', () => press(closeButton(), ' ')],
    ['Escape with focus lost', () => press(document.body, 'Escape')],
  ])('closes on %s', (_name, dismiss) => {
    openArmed();
    act(() => dismiss());
    expect(card()).toBeNull();
  });

  it.each([
    ['tap', () => tap(screen.getByText(TEXT))],
    ['X', () => tap(closeButton())],
    ['Escape', () => press(closeButton(), 'Escape')],
    ['Enter', () => press(closeButton(), 'Enter')],
  ])('ignores a %s in the first 400 ms', (_name, dismiss) => {
    seed();
    render(<BossIntroCard />);
    wait(399);
    act(() => dismiss());
    expect(card()).not.toBeNull();
  });

  it('ignores a press that started early and ended late', () => {
    seed();
    render(<BossIntroCard />);
    fireEvent.pointerDown(backdrop());
    fireEvent.keyDown(closeButton(), { key: 'Enter' });
    wait(400);
    fireEvent.click(backdrop());
    fireEvent.keyUp(closeButton(), { key: 'Enter' });
    expect(card()).not.toBeNull();
  });

  it('ignores a repeating key', () => {
    openArmed();
    fireEvent.keyDown(closeButton(), { key: 'Enter', repeat: true });
    fireEvent.keyUp(closeButton(), { key: 'Enter' });
    expect(card()).not.toBeNull();
  });

  it.each([
    ['a tap on the card', () => tap(screen.getByText(TEXT))],
    ['a tap on the backdrop', () => tap(backdrop())],
    ['a tap on the X', () => tap(closeButton())],
    ['Escape', () => press(closeButton(), 'Escape')],
    ['Enter', () => press(closeButton(), 'Enter')],
    ['Space', () => press(closeButton(), ' ')],
  ])('lets no window or document listener see %s', (_name, dismiss) => {
    openArmed();
    const seen: string[] = [];
    const types = ['keydown', 'keyup', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click'];
    const record = (e: Event) => void seen.push(e.type);
    const listeners = [window, document].flatMap((target) =>
      [true, false].flatMap((capture) => types.map((type) => ({ target, type, capture }))),
    );
    listeners.forEach((l) => l.target.addEventListener(l.type, record, l.capture));
    act(() => dismiss());
    listeners.forEach((l) => l.target.removeEventListener(l.type, record, l.capture));
    expect(card()).toBeNull();
    expect(seen).toEqual([]);
  });

  it('leaves other keys, and the release of a key held from before, alone', () => {
    openArmed();
    const down = vi.fn();
    const up = vi.fn();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    press(closeButton(), 'Tab');
    fireEvent.keyUp(closeButton(), { key: 'Enter' });
    window.removeEventListener('keydown', down);
    window.removeEventListener('keyup', up);
    expect(down).toHaveBeenCalledTimes(1);
    expect(up).toHaveBeenCalledTimes(2);
    expect(card()).not.toBeNull();
  });

  it('leaves presses outside the card alone', () => {
    openArmed();
    const outside = document.body.appendChild(document.createElement('button'));
    const clicked = vi.fn();
    outside.addEventListener('click', clicked);
    tap(outside);
    outside.remove();
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['dismissal', () => tap(backdrop())],
    ['running out', () => void vi.advanceTimersByTime(BOSS_INTRO_MS)],
  ])('does not reopen after %s', (_name, finish) => {
    const view = openArmed();
    act(() => finish());
    expect(card()).toBeNull();

    // The client's copy of bossIntro outlives the hold.
    seed({ bossIntro: { ...INTRO } });
    expect(card()).toBeNull();
    view.unmount();
    render(<BossIntroCard />);
    expect(card()).toBeNull();
    seed({ gamePhase: 'discussion' });
    seed();
    expect(card()).toBeNull();
  });

  it('opens for the next new boss', () => {
    openArmed();
    wait(BOSS_INTRO_MS);
    seed({ bossIntro: { bossId: 'boss-2', sprite: 'meeting-lich.png' } });
    expect(screen.getByRole('dialog', { name: 'Meeting Lich' })).toBeTruthy();
  });

  it('runs its full time when an update removes bossIntro', () => {
    openArmed();
    seed({ bossIntro: undefined });
    wait(BOSS_INTRO_MS - 401);
    expect(card()).not.toBeNull();
    wait(1);
    expect(card()).toBeNull();
  });

  it('closes at once, and for good, when the battle phase ends', () => {
    openArmed();
    seed({ gamePhase: 'discussion' });
    expect(card()).toBeNull();
    seed();
    expect(card()).toBeNull();
  });

  it('gives no card to someone still choosing an avatar, then or afterwards', () => {
    seed({}, { hasSelectedAvatar: false });
    render(<BossIntroCard />);
    expect(card()).toBeNull();
    seed();
    expect(card()).toBeNull();
  });

  it.each([
    ['an unknown sprite', { bossIntro: { bossId: 'b', sprite: 'constructor' } }],
    ['a boss without intro text', { bossIntro: { bossId: 'b', sprite: 'bug-hydra.png' } }],
    ['a Simple lobby', { gameMode: 'simple' }],
    ['another phase', { gamePhase: 'lobby' }],
    ['no introduction', { bossIntro: undefined }],
  ])('shows nothing for %s', (_name, over) => {
    seed(over);
    render(<BossIntroCard />);
    expect(card()).toBeNull();
  });
});

describe('rotate prompt while the card is up', () => {
  const prompt = () => screen.queryByText('Rotate Your Device');

  it('waits until the card closes', () => {
    seed();
    render(
      <>
        <RotateDeviceOverlay />
        <BossIntroCard />
      </>,
    );
    expect(card()).not.toBeNull();
    expect(prompt()).toBeNull();
    wait(BOSS_INTRO_MS);
    expect(prompt()).not.toBeNull();
  });

  it('stays dismissed after a card has come and gone', () => {
    seed({ bossIntro: undefined });
    render(
      <>
        <RotateDeviceOverlay />
        <BossIntroCard />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Continue Anyway' }));
    seed();
    wait(BOSS_INTRO_MS);
    expect(prompt()).toBeNull();
  });
});
