import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SettingsPopover } from './SettingsPopover';
import { useQuality } from '@/lib/settings/qualitySettings';
import { useAudio } from '@/lib/stores/useAudio';

let mockCanPlayMusic = false;
vi.mock('@/lib/permissions', () => ({
  useCanPerform: (action: string) => action === 'youtube' && mockCanPlayMusic,
}));

function reset() {
  localStorage.clear();
  mockCanPlayMusic = false;
  act(() => {
    useAudio.setState({ masterVolume: 0.75, devMuteOverride: false });
    useQuality.setState({ settingsOpen: false, autoLevel: 'high', animationsOverride: null });
    useQuality.getState().setChoice('auto');
  });
}

function open() {
  fireEvent.click(screen.getByRole('button', { name: /Settings/ }));
}

describe('SettingsPopover', () => {
  beforeEach(reset);

  it('opens from the trigger', () => {
    render(<SettingsPopover />);
    const trigger = screen.getByRole('button', { name: '⚙️ Settings' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
  });

  it('renders quality radios in order with a checked prefix', () => {
    render(<SettingsPopover />);
    open();
    const group = screen.getByRole('radiogroup', { name: 'Graphics quality' });
    const radios = Array.from(group.querySelectorAll('[role="radio"]'));
    expect(radios.map((r) => r.textContent?.replace('✓ ', ''))).toEqual([
      'Auto',
      'Low',
      'Medium',
      'High',
    ]);
    expect(radios[0].getAttribute('aria-checked')).toBe('true');
    expect(radios[0].textContent).toMatch(/^✓/);
  });

  it('selecting Low updates the store', () => {
    render(<SettingsPopover />);
    open();
    fireEvent.click(screen.getByRole('radio', { name: 'Low' }));
    expect(useQuality.getState().choice).toBe('low');
  });

  it('shows the Auto helper only for auto', () => {
    act(() => useQuality.getState().applyAutoGuess('low'));
    render(<SettingsPopover />);
    open();
    expect(screen.getByText('Auto is using Low right now.')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Medium' }));
    expect(screen.queryByText('Auto is using Low right now.')).toBeNull();
  });

  it('keeps a manual Animations pick when Quality changes', () => {
    render(<SettingsPopover />);
    open();
    expect(
      screen.getByText('Reduced turns off afterimages, screen shake and extra effects.'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Reduced/ }));
    expect(useQuality.getState().animations).toBe('reduced');
    fireEvent.click(screen.getByRole('radio', { name: 'High' }));
    expect(useQuality.getState().animations).toBe('reduced');
  });

  it('focuses the panel on open, so an arrow key does not move the volume', () => {
    render(<SettingsPopover />);
    open();
    const slider = screen.getByRole('slider', { name: 'Master volume' });
    expect(document.activeElement).not.toBe(slider);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'ArrowLeft' });
    expect(useAudio.getState().masterVolume).toBe(0.75);
  });

  it('opens from the store and closes on Escape', () => {
    render(<SettingsPopover />);
    act(() => useQuality.getState().setSettingsOpen(true));
    expect(screen.getByRole('radiogroup', { name: 'Animations' })).toBeTruthy();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(useQuality.getState().settingsOpen).toBe(false);
  });

  it('shows the master volume slider at 75 by default', () => {
    render(<SettingsPopover />);
    open();
    const slider = screen.getByRole('slider', { name: 'Master volume' });
    expect(slider.getAttribute('aria-valuenow')).toBe('75');
    expect(slider.getAttribute('aria-valuetext')).toBe('75 percent');
    expect(screen.getByText('75%')).toBeTruthy();
  });

  it('moving the slider sets the master volume and the label', () => {
    render(<SettingsPopover />);
    open();
    const slider = screen.getByRole('slider', { name: 'Master volume' });
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    expect(useAudio.getState().masterVolume).toBeCloseTo(0.7);
    expect(screen.getByText('70%')).toBeTruthy();
  });

  it('shows no boss music section to a player who is not the host', () => {
    render(<SettingsPopover />);
    open();
    expect(screen.queryByText(/Boss Music/)).toBeNull();
    expect(screen.queryByPlaceholderText('https://www.youtube.com/watch?v=...')).toBeNull();
  });

  it('shows the Custom Boss Music section to the host, below Animations', () => {
    mockCanPlayMusic = true;
    render(<SettingsPopover />);
    open();
    const heading = screen.getByText('Custom Boss Music');
    expect(screen.getByLabelText('YouTube video URL')).toBeTruthy();
    const animations = screen.getByRole('radiogroup', { name: 'Animations' });
    expect(animations.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('volumeOnly never shows the boss music section, even to the host', () => {
    mockCanPlayMusic = true;
    render(<SettingsPopover variant="volumeOnly" />);
    fireEvent.click(screen.getByRole('button', { name: 'Sound settings' }));
    expect(screen.queryByText('Custom Boss Music')).toBeNull();
  });

  it('volumeOnly hides Quality and Animations and uses the icon trigger', () => {
    render(<SettingsPopover variant="volumeOnly" />);
    const trigger = screen.getByRole('button', { name: 'Sound settings' });
    expect(trigger.textContent).toBe('🔊');
    fireEvent.click(trigger);
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.getByRole('slider', { name: 'Master volume' })).toBeTruthy();
  });

  it('volumeOnly trigger shows muted when effective volume is 0', () => {
    act(() => useAudio.setState({ masterVolume: 0 }));
    render(<SettingsPopover variant="volumeOnly" />);
    expect(screen.getByRole('button', { name: 'Sound settings' }).textContent).toBe('🔇');
  });
});
