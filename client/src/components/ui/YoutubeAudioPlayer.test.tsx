import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAudio } from '@/lib/stores/useAudio';
import { YoutubeAudioPlayer } from './YoutubeAudioPlayer';

describe('YoutubeAudioPlayer', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    useAudio.setState({ youtubePlayer: null });
  });

  it('registers its player when ready and clears it on unmount', () => {
    const player = {
      destroy: vi.fn(), setVolume: vi.fn(), loadVideoById: vi.fn(),
      playVideo: vi.fn(), pauseVideo: vi.fn(), stopVideo: vi.fn(),
    };
    let ready = () => {};
    vi.stubGlobal('YT', {
      Player: function (_node: unknown, options: { events: { onReady: (e: unknown) => void } }) {
        ready = () => options.events.onReady({ target: player });
        return player;
      },
    });

    const view = render(<YoutubeAudioPlayer />);
    act(() => ready());
    expect(useAudio.getState().youtubePlayer).toBe(player);

    view.unmount();
    expect(player.destroy).toHaveBeenCalledOnce();
    expect(useAudio.getState().youtubePlayer).toBeNull();
  });
});
