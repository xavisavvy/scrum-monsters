import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { useQuality } from '@/lib/settings/qualitySettings';
import { RotateDeviceOverlay } from './RotateDeviceOverlay';

const motionPrefs = vi.hoisted(() => ({ reduced: false }));
vi.mock('framer-motion', async importOriginal => ({
  ...(await importOriginal<object>()),
  useReducedMotion: () => motionPrefs.reduced,
}));
vi.mock('@/hooks/use-is-mobile', () => ({ useIsMobile: () => true }));
vi.mock('@/hooks/useOrientation', () => ({ useOrientation: () => true }));

function iconAnimation() {
  useGameState.setState({ currentLobby: { gamePhase: 'battle' } as any });
  render(<RotateDeviceOverlay />);
  return screen.getByRole('dialog').querySelector<HTMLElement>('[aria-hidden="true"]')!.style.animation;
}

describe('RotateDeviceOverlay icon', () => {
  afterEach(() => {
    motionPrefs.reduced = false;
    useQuality.setState({ animations: 'full' });
    useGameState.setState({ currentLobby: null });
  });

  it('spins by default', () => {
    useQuality.setState({ animations: 'full' });
    expect(iconAnimation()).toContain('spin');
  });

  it("holds still with the device's reduced motion setting", () => {
    useQuality.setState({ animations: 'full' });
    motionPrefs.reduced = true;
    expect(iconAnimation()).toBe('');
  });

  it("holds still with the game's reduced animations setting", () => {
    useQuality.setState({ animations: 'reduced' });
    expect(iconAnimation()).toBe('');
  });
});
