import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MusicControls } from './MusicControls';

// ---------------------------------------------------------------------------
// Mutable mock state — tests mutate these before render
// ---------------------------------------------------------------------------

let mockIsHost = false;
let mockHostId = 'host-player-123';
let mockIsYoutubeAudioActive = false;
const mockSocketEmit = vi.fn();

// ---------------------------------------------------------------------------
// Store mocks
// ---------------------------------------------------------------------------

vi.mock('@/lib/stores/useGameState', () => ({
  useGameState: (selector?: (s: unknown) => unknown) => {
    const state = { currentPlayer: { id: mockHostId, isHost: mockIsHost, name: 'Player' } };
    return selector ? selector(state) : state;
  },
}));

vi.mock('@/lib/stores/useAudio', () => ({
  useAudio: (selector?: (s: unknown) => unknown) => {
    const state = {
      isYoutubeAudioActive: mockIsYoutubeAudioActive,
      youtubeUrl: '',
    };
    return selector ? selector(state) : state;
  },
}));

vi.mock('@/lib/permissions', () => ({
  useCanPerform: (action: string) => action === 'youtube' && mockIsHost,
}));

vi.mock('@/components/ui/MuteButton', () => ({
  MuteButton: () => <button aria-label="Mute all sound">🔊</button>,
}));

vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: (selector?: (s: unknown) => unknown) => {
    const state = { socket: { emit: mockSocketEmit } };
    return selector ? selector(state) : state;
  },
}));

// ---------------------------------------------------------------------------
// Mock youtubeTitle: keep pure helpers real, mock only the async fetch
// ---------------------------------------------------------------------------

vi.mock('@/lib/utils/youtubeTitle', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/utils/youtubeTitle')>();
  return {
    ...real,
    fetchYoutubeTitle: vi.fn().mockResolvedValue('Mock Video Title'),
  };
});

vi.mock('@/components/ui/SettingsPopover', () => ({
  SettingsPopover: () => <button>⚙️ Settings</button>,
}));

// ---------------------------------------------------------------------------
// Mock UI primitives (simple pass-throughs for RTL)
// ---------------------------------------------------------------------------

vi.mock('@/components/ui/retro-button', () => ({
  RetroButton: ({
    children,
    onClick,
    disabled,
    className,
  }: {
    children: React.ReactNode;
    onClick?: () => void;
    disabled?: boolean;
    className?: string;
  }) => (
    <button onClick={onClick} disabled={disabled} className={className}>
      {children}
    </button>
  ),
}));

vi.mock('@/components/ui/retro-card', () => ({
  RetroCard: ({
    children,
    title,
  }: {
    children: React.ReactNode;
    title?: string;
  }) => (
    <div data-testid="retro-card">
      {title && <h3>{title}</h3>}
      {children}
    </div>
  ),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const HOST_ID = 'host-player-123';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('MusicControls', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    // Reset mutable state to defaults
    mockIsHost = false;
    mockHostId = HOST_ID;
    mockIsYoutubeAudioActive = false;
  });

  // -------------------------------------------------------------------------
  // Non-host: read-only status
  // -------------------------------------------------------------------------

  describe('non-host render', () => {
    it('has one mute button, no Boss Music button and no Music Settings', () => {
      mockIsHost = false;
      render(<MusicControls />);
      expect(screen.getAllByRole('button', { name: 'Mute all sound' })).toHaveLength(1);
      expect(screen.queryByText(/Boss Music/)).toBeNull();
      expect(screen.queryByText(/Music Settings/)).toBeNull();
    });

    it('does NOT render the URL input', () => {
      mockIsHost = false;
      render(<MusicControls />);
      expect(
        screen.queryByPlaceholderText('https://www.youtube.com/watch?v=...'),
      ).toBeNull();
      expect(screen.queryByRole('textbox')).toBeNull();
    });

    it('shows "Music stopped" when isYoutubeAudioActive is false', () => {
      mockIsHost = false;
      mockIsYoutubeAudioActive = false;
      render(<MusicControls />);
      expect(screen.getByText('Music stopped')).toBeTruthy();
    });

    it('hides the status line with showStatus={false} (Simple screen)', () => {
      mockIsHost = false;
      mockIsYoutubeAudioActive = false;
      render(<MusicControls showStatus={false} />);
      expect(screen.queryByText(/Music playing|Music stopped/)).toBeNull();
      expect(screen.getByRole('button', { name: 'Mute all sound' })).toBeTruthy();
    });

    it('shows "Music playing" when isYoutubeAudioActive is true', () => {
      mockIsHost = false;
      mockIsYoutubeAudioActive = true;
      render(<MusicControls />);
      expect(screen.getByText(/Music playing/)).toBeTruthy();
    });
  });

  // -------------------------------------------------------------------------
  // Host: the boss music form moved into the Settings popover
  // -------------------------------------------------------------------------

  describe('host render', () => {
    it('has no separate Music Settings button or URL input', () => {
      mockIsHost = true;
      render(<MusicControls />);
      expect(screen.queryByText(/Music Settings/)).toBeNull();
      expect(screen.queryByPlaceholderText('https://www.youtube.com/watch?v=...')).toBeNull();
      expect(screen.getAllByRole('button', { name: 'Mute all sound' })).toHaveLength(1);
    });

    it('shows "Music playing" only while YouTube audio is active', () => {
      mockIsHost = true;
      mockIsYoutubeAudioActive = false;
      const { unmount } = render(<MusicControls />);
      expect(screen.queryByText(/Music playing|Music stopped/)).toBeNull();
      unmount();
      mockIsYoutubeAudioActive = true;
      render(<MusicControls />);
      expect(screen.getByText(/Music playing/)).toBeTruthy();
    });
  });
});

describe('MusicControls settings trigger', () => {
  it.each([true, false])('renders the Settings trigger (host=%s)', (host) => {
    mockIsHost = host;
    render(<MusicControls />);
    expect(screen.getByRole('button', { name: '⚙️ Settings' })).toBeTruthy();
  });
});
