import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BossMusicSection } from './BossMusicSection';
import { saveHistory } from '@/lib/utils/musicHistory';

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



// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const HOST_ID = 'host-player-123';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('BossMusicSection', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    mockIsHost = false;
    mockHostId = HOST_ID;
    mockIsYoutubeAudioActive = false;
  });

  it('renders nothing for a player who may not start YouTube audio', () => {
    const { container } = render(<BossMusicSection />);
    expect(container.innerHTML).toBe('');
  });

  it('shows the Stop control while YouTube audio is playing and emits youtube_stop', () => {
    mockIsHost = true;
    mockIsYoutubeAudioActive = true;
    render(<BossMusicSection />);
    expect(screen.getByText(/YouTube audio playing/)).toBeTruthy();
    fireEvent.click(screen.getByText('Stop'));
    expect(mockSocketEmit).toHaveBeenCalledWith('youtube_stop');
  });

  it('calls onPlayed after a submit so the popover can close', async () => {
    mockIsHost = true;
    const onPlayed = vi.fn();
    render(<BossMusicSection onPlayed={onPlayed} />);
    fireEvent.change(screen.getByPlaceholderText('https://www.youtube.com/watch?v=...'), {
      target: { value: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
    });
    fireEvent.click(screen.getByText('Play YouTube Audio'));
    await waitFor(() => expect(onPlayed).toHaveBeenCalledTimes(1));
  });

  // -------------------------------------------------------------------------
  // Host: the form renders directly (it lives inside the Settings popover)
  // -------------------------------------------------------------------------

  describe('host render', () => {
    it('renders the section heading', () => {
      mockIsHost = true;
      render(<BossMusicSection />);
      expect(screen.getByText('Custom Boss Music')).toBeTruthy();
    });

    it('shows the URL input', () => {
      mockIsHost = true;
      render(<BossMusicSection />);
      expect(
        screen.getByPlaceholderText('https://www.youtube.com/watch?v=...'),
      ).toBeTruthy();
    });

    it('Play button is disabled when URL input is empty', () => {
      mockIsHost = true;
      render(<BossMusicSection />);
      const playBtn = screen.getByText('Play YouTube Audio') as HTMLButtonElement;
      expect(playBtn.disabled).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // History: pre-fills URL input when entry clicked
  // -------------------------------------------------------------------------

  describe('history pre-fill', () => {
    it('clicking a history entry sets the input value; does NOT emit', async () => {
      // Seed two history items under the host's key
      saveHistory(HOST_ID, {
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        title: 'Never Gonna Give You Up',
        usedAt: Date.now() - 2000,
      });
      saveHistory(HOST_ID, {
        url: 'https://www.youtube.com/watch?v=L_jWHffIx5E',
        title: 'All Star',
        usedAt: Date.now() - 1000,
      });

      mockIsHost = true;
      render(<BossMusicSection />);

      // Wait for history entries to appear
      await waitFor(() => {
        expect(screen.getByText('Never Gonna Give You Up')).toBeTruthy();
      });

      // Click the history entry
      fireEvent.click(screen.getByText('Never Gonna Give You Up'));

      // Input should be pre-filled
      const input = screen.getByPlaceholderText(
        'https://www.youtube.com/watch?v=...',
      ) as HTMLInputElement;
      expect(input.value).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');

      // No socket emit fired by the history click alone
      expect(mockSocketEmit).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // Submit: valid watch?v= URL
  // -------------------------------------------------------------------------

  describe('submit valid watch URL', () => {
    it('emits youtube_play with non-empty videoId and the correct url', async () => {
      mockIsHost = true;
      render(<BossMusicSection />);

      const input = screen.getByPlaceholderText(
        'https://www.youtube.com/watch?v=...',
      ) as HTMLInputElement;
      const validUrl = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
      fireEvent.change(input, { target: { value: validUrl } });

      fireEvent.click(screen.getByText('Play YouTube Audio'));

      await waitFor(() => {
        expect(mockSocketEmit).toHaveBeenCalledWith('youtube_play', {
          videoId: 'dQw4w9WgXcQ',
          url: validUrl,
        });
      });

      // Confirm the emit payload has non-empty videoId and no playlistId key
      const emitCall = mockSocketEmit.mock.calls.find(
        (args: unknown[]) => args[0] === 'youtube_play',
      );
      expect(emitCall).toBeDefined();
      const payload = emitCall![1] as Record<string, unknown>;
      expect(payload.videoId).not.toBe('');
      expect('playlistId' in payload).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // Submit: bare playlist?list= URL
  // -------------------------------------------------------------------------

  describe('submit bare playlist URL', () => {
    it('shows the inline note and emits youtube_play with videoId="" and no playlistId', async () => {
      mockIsHost = true;
      render(<BossMusicSection />);

      const input = screen.getByPlaceholderText(
        'https://www.youtube.com/watch?v=...',
      ) as HTMLInputElement;
      const playlistUrl =
        'https://www.youtube.com/playlist?list=PLrEnWoR732-BHrPp_Pm8_VleD68f9s14-';
      fireEvent.change(input, { target: { value: playlistUrl } });

      // Inline note should appear before submit
      expect(
        screen.getByText(/This playlist URL may not play inline/),
      ).toBeTruthy();

      // Submit
      fireEvent.click(screen.getByText('Play YouTube Audio'));

      await waitFor(() => {
        expect(mockSocketEmit).toHaveBeenCalledWith('youtube_play', {
          videoId: '',
          url: playlistUrl,
        });
      });

      // Confirm: videoId === '' and no playlistId key
      const emitCall = mockSocketEmit.mock.calls.find(
        (args: unknown[]) => args[0] === 'youtube_play',
      );
      expect(emitCall).toBeDefined();
      const payload = emitCall![1] as Record<string, unknown>;
      expect(payload.videoId).toBe('');
      expect('playlistId' in payload).toBe(false);
    });
  });
});
