import { act, render } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useAudio } from './useAudio';
import { useLobbyTheme } from '@/lib/hooks/useLobbyTheme';
import { pauseAudioWhenHidden } from '@/lib/audio/pauseWhenHidden';

// Counts what is really sounding. Every element ever created is listed, so a
// track the store has lost track of still shows up.
const all: FakeAudio[] = [];
let volumeLocked = false; // iPhones ignore volume writes and always read 1
let refusePlay = false;

class FakeAudio {
  paused = true;
  loop = false;
  currentTime = 0;
  preload = '';
  private level = 1;
  private listeners: Record<string, Array<() => void>> = {};
  constructor(public src: string) {
    all.push(this);
  }
  get volume() {
    return volumeLocked ? 1 : this.level;
  }
  set volume(v: number) {
    this.level = v;
  }
  play() {
    if (refusePlay) return Promise.reject(new Error('NotAllowedError'));
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  addEventListener(type: string, fn: () => void) {
    (this.listeners[type] ??= []).push(fn);
  }
  cloneNode() {
    return new FakeAudio(this.src);
  }
}
const make = (src: string) => new FakeAudio(src) as unknown as HTMLAudioElement;
const sounding = () => all.filter((a) => !a.paused).map((a) => a.src);
const audio = () => useAudio.getState();
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

function makeYoutube() {
  return {
    playVideo: vi.fn(), pauseVideo: vi.fn(), stopVideo: vi.fn(), setVolume: vi.fn(),
    mute: vi.fn(), unMute: vi.fn(), destroy: vi.fn(), loadVideoById: vi.fn(),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('Audio', FakeAudio);
  all.length = 0;
  volumeLocked = false;
  refusePlay = false;
  localStorage.clear();
  useAudio.setState({
    masterVolume: 0.75, devMuteOverride: false, isMuted: false, isPageHidden: false,
    menuMusic: null, lobbyMusic: null, bossMusic: null, backgroundMusic: null,
    walkingSound: null, hitSound: null, youtubePlayer: null, musicTracks: [],
    isMenuMusicPlaying: false, isLobbyMusicPlaying: false, isBossMusicPlaying: false,
    isBackgroundMusicPlaying: false, isYoutubeAudioActive: false, isTransitioning: false,
  });
  audio().setMenuMusic(make('menu'));
  audio().setBossMusic(make('boss'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Theme({ active }: { active: boolean }) {
  useLobbyTheme(active);
  return null;
}
const THEME = '/sounds/lobby-theme.mp3';

describe('lobby track handover between screens', () => {
  it('leaves one track, under the slider, when the old screen cleans up last', () => {
    const lobby = render(<Theme active />);
    const round = render(<Theme active />); // the Simple round starts first...
    lobby.unmount(); // ...and only then does the lobby screen clean up
    expect(sounding()).toEqual([THEME]);

    audio().setMasterVolume(0.1);
    expect(all.find((a) => !a.paused)!.volume).toBeCloseTo(0.04);

    const back = render(<Theme active />);
    round.unmount();
    expect(sounding()).toEqual([THEME]);

    audio().setMasterVolume(0);
    expect(sounding()).toEqual([]);
    audio().setMasterVolume(0.5);
    expect(sounding()).toEqual([THEME]);
    back.unmount();
    expect(sounding()).toEqual([]);
  });
});

describe.each([
  ['Android', false],
  ['iPhone', true],
])('one track at a time (%s)', (_name, locked) => {
  beforeEach(() => {
    volumeLocked = locked;
  });

  it('menu music ends when the lobby track starts', async () => {
    audio().fadeInMenuMusic();
    await wait(2100);
    audio().fadeOutMenuMusic();
    render(<Theme active />);
    await wait(1100);
    expect(sounding()).toEqual([THEME]);
  });

  it('a boss fade-in does not cut a menu fade-out short', async () => {
    audio().fadeInMenuMusic();
    await wait(2100);
    audio().fadeOutMenuMusic();
    await wait(200);
    audio().fadeInBossMusic();
    await wait(1100);
    expect(sounding()).toEqual(['boss']);
  });

  it('unmuting in a game does not bring the menu music back', async () => {
    audio().fadeInMenuMusic();
    await wait(2100);
    audio().fadeOutMenuMusic();
    await wait(1100);
    render(<Theme active />);
    audio().toggleMute();
    audio().toggleMute();
    await wait(2100);
    expect(sounding()).toEqual([THEME]);
  });

  it('mute stops the boss track and unmute restores it', async () => {
    audio().fadeInBossMusic();
    await wait(1000);
    audio().toggleMute();
    expect(sounding()).toEqual([]);
    audio().toggleMute();
    expect(sounding()).toEqual(['boss']);
  });

  it('a battle that starts muted gets its music on unmute', async () => {
    audio().setMasterVolume(0);
    audio().fadeInBossMusic();
    expect(sounding()).toEqual([]);
    audio().setMasterVolume(0.5);
    expect(sounding()).toEqual(['boss']);
  });

  it('both boss fade-outs end, and a new fight during one still has music', async () => {
    audio().fadeInBossMusic();
    await wait(1000);
    audio().fadeOutBossMusicSlowly();
    await wait(1000);
    audio().fadeInBossMusic();
    await wait(6000);
    expect(sounding()).toEqual(['boss']);
    audio().fadeOutBossMusicSlowly();
    await wait(5100);
    expect(sounding()).toEqual([]);
    audio().fadeInBossMusic();
    await wait(1000);
    audio().fadeOutBossMusic();
    await wait(700);
    expect(sounding()).toEqual([]);
  });

  it('switching menu tracks leaves only the new one', async () => {
    const next = make('second');
    useAudio.setState({
      currentTrackIndex: 0,
      musicTracks: [{ name: 'a', file: '', audio: audio().menuMusic! }, { name: 'b', file: '', audio: next }],
    });
    audio().fadeInMenuMusic();
    await wait(2100);
    audio().switchToNextTrack();
    await wait(1500);
    expect(sounding()).toEqual(['second']);
    expect(audio().isTransitioning).toBe(false);
    // Leaving in the middle of a switch must not lock later switches
    audio().switchToNextTrack();
    await wait(100);
    audio().fadeOutMenuMusic();
    await wait(1100);
    expect(sounding()).toEqual([]);
    expect(audio().isTransitioning).toBe(false);
  });
});

describe('the slider reaches every sound', () => {
  it('changes effects that are already sounding, and 0 stops them', () => {
    useAudio.setState({ hitSound: make('hit') });
    audio().playHit();
    const clone = all[all.length - 1];
    audio().setMasterVolume(0.1);
    expect(clone.volume).toBeCloseTo(0.03);
    audio().setMasterVolume(0);
    expect(sounding()).toEqual([]);
  });

  it('applies in the middle of a fade', async () => {
    audio().fadeInMenuMusic();
    await wait(1000);
    const before = audio().menuMusic!.volume;
    audio().setMasterVolume(0.075);
    expect(audio().menuMusic!.volume).toBeCloseTo(before / 10);
  });

  it('pauses YouTube at 0 and plays it again above 0', () => {
    const yt = makeYoutube();
    audio().setYoutubePlayer(yt);
    audio().playYoutubeAudio('abc');
    audio().setMasterVolume(0);
    expect(yt.pauseVideo).toHaveBeenCalledTimes(1);
    audio().setMasterVolume(0.5);
    expect(yt.playVideo).toHaveBeenCalledTimes(1);
  });

  it('plays a YouTube track that was started while muted once unmuted', () => {
    const yt = makeYoutube();
    audio().setYoutubePlayer(yt);
    audio().setMasterVolume(0);
    audio().playYoutubeAudio('abc');
    expect(yt.loadVideoById).not.toHaveBeenCalled();
    audio().setMasterVolume(0.5);
    expect(yt.loadVideoById).toHaveBeenCalledWith('abc');
    expect(yt.setVolume).toHaveBeenLastCalledWith(50);
  });
});

describe('YouTube replaces the game music', () => {
  it('holds the lobby track, then gives it back', () => {
    render(<Theme active />);
    audio().setYoutubePlayer(makeYoutube());
    audio().playYoutubeAudio('abc');
    expect(sounding()).toEqual([]);
    audio().stopYoutubeAudio();
    expect(sounding()).toEqual([THEME]);
  });

  it('does not hold the music after its player is gone', () => {
    render(<Theme active />);
    audio().setYoutubePlayer(makeYoutube());
    audio().playYoutubeAudio('abc');
    audio().setYoutubePlayer(null);
    expect(sounding()).toEqual([THEME]);
  });
});

describe('a hidden page', () => {
  let visibility: 'visible' | 'hidden';
  let stop: () => void;
  const show = (state: 'visible' | 'hidden') => {
    visibility = state;
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const start = (touch: boolean) => {
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    vi.stubGlobal('matchMedia', () => ({ matches: touch }));
    stop = pauseAudioWhenHidden();
  };
  afterEach(() => {
    stop();
    vi.restoreAllMocks();
  });

  it('is silent on a phone and resumes when shown', () => {
    start(true);
    render(<Theme active />);
    show('hidden');
    expect(sounding()).toEqual([]);
    show('visible');
    expect(sounding()).toEqual([THEME]);
  });

  it('resumes with the track of the current screen, not the one it paused', async () => {
    start(true);
    const lobby = render(<Theme active />);
    show('hidden');
    lobby.unmount();
    audio().fadeInBossMusic();
    expect(sounding()).toEqual([]);
    show('visible');
    expect(sounding()).toEqual(['boss']);
  });

  it('stays silent when shown again while muted', () => {
    start(true);
    render(<Theme active />);
    audio().setMasterVolume(0);
    show('hidden');
    show('visible');
    expect(sounding()).toEqual([]);
  });

  it('tries again on the next tap when the phone refuses to resume', async () => {
    start(true);
    render(<Theme active />);
    show('hidden');
    refusePlay = true;
    show('visible');
    await wait(0);
    expect(sounding()).toEqual([]);
    refusePlay = false;
    document.dispatchEvent(new Event('pointerdown'));
    expect(sounding()).toEqual([THEME]);
  });

  it('keeps playing on a computer', () => {
    start(false);
    render(<Theme active />);
    show('hidden');
    expect(sounding()).toEqual([THEME]);
  });
});
