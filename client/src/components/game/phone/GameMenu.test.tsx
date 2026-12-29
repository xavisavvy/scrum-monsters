import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GameMenu,
  HelpRows,
  MenuButton,
  MenuRow,
  MusicStatusRow,
  SettingsRow,
  SoundRow,
} from './GameMenu';
import { useQuality } from '@/lib/settings/qualitySettings';
import { useAudio } from '@/lib/stores/useAudio';
import { useTutorial } from '@/lib/stores/useTutorial';
import { useGameState } from '@/lib/stores/useGameState';
import type { Lobby } from '@shared/gameEvents';
import { LogOut } from 'lucide-react';

let mockCanPlayMusic = false;
vi.mock('@/lib/permissions', () => ({
  useCanPerform: (action: string) => action === 'youtube' && mockCanPlayMusic,
}));

const abandon = vi.fn();

function Harness({ closeKey = 'battle' }: { closeKey?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <MenuButton aria-expanded={open} onClick={() => setOpen(true)} />
      <GameMenu open={open} onOpenChange={setOpen} closeKey={closeKey}>
        <SoundRow />
        <SettingsRow />
        <MusicStatusRow />
        <HelpRows />
        <MenuRow icon={LogOut} label="Abandon Quest" tone="danger" onSelect={abandon} />
      </GameMenu>
    </>
  );
}

const menuButton = () => screen.getByTestId('menu-button');
const openMenu = () => {
  fireEvent.click(menuButton());
  return screen.getByRole('dialog', { name: 'Menu' });
};
const row = (name: string) => within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('button', { name });
const menuGone = () => waitFor(() => expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull());

describe('GameMenu', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    mockCanPlayMusic = false;
    act(() => {
      useQuality.setState({ settingsOpen: false });
      useAudio.setState({ masterVolume: 0.75, devMuteOverride: false, isYoutubeAudioActive: false });
    });
  });

  it('has a named menu button that opens a dialog', () => {
    render(<Harness />);
    const button = screen.getByRole('button', { name: 'Menu' });
    expect(button.getAttribute('aria-haspopup')).toBe('dialog');
    expect(button.getAttribute('data-hint-target')).toBe('help-menu');
  });

  it('moves focus into the dialog, and Escape returns it to the menu button', async () => {
    render(<Harness />);
    // No focus() here: a tap on iOS does not focus a button either.
    const dialog = openMenu();
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await menuGone();
    await waitFor(() => expect(document.activeElement).toBe(menuButton()));
  });

  it('Settings closes the menu, opens the settings panel and returns focus afterwards', async () => {
    render(<Harness />);
    openMenu();
    fireEvent.click(row('Settings'));
    await menuGone();
    await waitFor(() => expect(useQuality.getState().settingsOpen).toBe(true));
    const panel = await screen.findByRole('dialog');
    expect(within(panel).getByRole('heading', { name: 'Settings' })).toBeTruthy();

    fireEvent.click(within(panel).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(useQuality.getState().settingsOpen).toBe(false));
    await waitFor(() => expect(document.activeElement).toBe(menuButton()));
  });

  it('mounts exactly one settings panel, with an unreachable trigger', () => {
    render(<Harness />);
    openMenu();
    const anchors = screen.getAllByTestId('settings-anchor');
    expect(anchors).toHaveLength(1);
    expect(anchors[0].getAttribute('tabindex')).toBe('-1');
    expect(anchors[0].getAttribute('aria-hidden')).toBe('true');
    expect(screen.queryByRole('button', { name: /⚙️ Settings/ })).toBeNull();
  });

  it('closes when the close key changes', async () => {
    const { rerender } = render(<Harness closeKey="battle" />);
    openMenu();
    rerender(<Harness closeKey="battle" />);
    expect(screen.getByRole('dialog', { name: 'Menu' })).toBeTruthy();
    rerender(<Harness closeKey="discussion" />);
    await menuGone();
  });

  it('mutes and unmutes from the sound row', () => {
    render(<Harness />);
    openMenu();
    expect(row('Sound on').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(row('Sound on'));
    expect(useAudio.getState().effectiveVolume()).toBe(0);
    expect(row('Sound off').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(row('Sound off'));
    expect(row('Sound on')).toBeTruthy();
  });

  it('replays the tutorial after closing, and resets hints', async () => {
    const startTutorial = vi.spyOn(useTutorial.getState(), 'startTutorial');
    const resetAll = vi.spyOn(useTutorial.getState(), 'resetAllTutorials');
    act(() => useGameState.setState({ currentLobby: { gamePhase: 'reveal' } as Lobby }));
    render(<Harness />);
    openMenu();
    fireEvent.click(row('Reset all hints'));
    expect(resetAll).toHaveBeenCalledTimes(1);

    fireEvent.click(row('Replay tutorial'));
    await menuGone();
    await waitFor(() => expect(startTutorial).toHaveBeenCalledWith('walkthrough:battle'));
    act(() => useGameState.setState({ currentLobby: null }));
  });

  it('shows the music status as text', () => {
    render(<Harness />);
    openMenu();
    const status = screen.getByText('Music stopped');
    expect(status.closest('button')).toBeNull();
    act(() => useAudio.setState({ isYoutubeAudioActive: true }));
    expect(screen.getByText('Music playing')).toBeTruthy();
  });

  it('shows no stopped status to whoever plays the music', () => {
    mockCanPlayMusic = true;
    render(<Harness />);
    openMenu();
    expect(screen.queryByText(/Music (playing|stopped)/)).toBeNull();
  });

  it('runs a plain row and draws a danger row in red', () => {
    render(<Harness />);
    openMenu();
    expect(row('Abandon Quest').className).toContain('text-[--jrpg-text-danger]');
    fireEvent.click(row('Abandon Quest'));
    expect(abandon).toHaveBeenCalledTimes(1);
  });
});
