import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import { MuteButton } from './MuteButton';
import { MusicControls } from './MusicControls';
import { useAudio } from '@/lib/stores/useAudio';

describe('MuteButton', () => {
  beforeEach(() => {
    localStorage.clear();
    act(() => useAudio.setState({ masterVolume: 0.75, devMuteOverride: false, isMuted: false }));
  });

  it('one click silences all sound and a second restores the volume', () => {
    render(<MuteButton />);
    const btn = screen.getByRole('button', { name: 'Mute all sound' });
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(btn);
    expect(useAudio.getState().effectiveVolume()).toBe(0);
    const unmute = screen.getByRole('button', { name: 'Unmute sound' });
    expect(unmute.getAttribute('aria-pressed')).toBe('true');
    expect(unmute.textContent).toBe('🔇');
    fireEvent.click(unmute);
    expect(useAudio.getState().effectiveVolume()).toBeCloseTo(0.75);
  });

  it('shows muted when volume is dragged to 0', () => {
    act(() => useAudio.getState().setMasterVolume(0));
    render(<MuteButton />);
    expect(screen.getByRole('button', { name: 'Unmute sound' })).toBeTruthy();
  });

  it('is in the HUD controls used by both the lobby and the battle screen', () => {
    render(<MusicControls />);
    expect(screen.getAllByRole('button', { name: 'Mute all sound' })).toHaveLength(1);
  });
});
