import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useAudio } from './useAudio';

function makeAudio(extra: Record<string, unknown> = {}) {
  const a = {
    volume: 1,
    paused: true,
    currentTime: 0,
    loop: false,
    play: vi.fn(function (this: { paused: boolean }) {
      this.paused = false;
      return Promise.resolve();
    }),
    pause: vi.fn(function (this: { paused: boolean }) {
      this.paused = true;
    }),
    cloneNode: vi.fn(),
    ...extra,
  };
  a.cloneNode = vi.fn(() => ({ ...makeClone() }));
  return a as unknown as HTMLAudioElement & { cloneNode: ReturnType<typeof vi.fn> };
}
function makeClone() {
  return {
    volume: 1,
    play: vi.fn(() => Promise.resolve()),
    pause: vi.fn(),
    addEventListener: vi.fn(),
  };
}

beforeEach(() => {
  localStorage.clear();
  useAudio.setState({
    masterVolume: 0.75,
    devMuteOverride: false,
    isMuted: false,
    menuMusic: null,
    lobbyMusic: null,
    bossMusic: null,
    backgroundMusic: null,
    walkingSound: null,
    hitSound: null,
    splatSound: null,
    youtubePlayer: null,
    isMenuMusicPlaying: false,
    isLobbyMusicPlaying: false,
    isBossMusicPlaying: false,
    isYoutubeAudioActive: false,
  });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useAudio master volume', () => {
  it('scales SFX and menu fade by master volume', async () => {
    vi.useFakeTimers();
    const hit = makeAudio();
    const clone = makeClone();
    (hit as unknown as { cloneNode: unknown }).cloneNode = vi.fn(() => clone);
    const menu = makeAudio();
    useAudio.setState({ masterVolume: 0.5, hitSound: hit, menuMusic: menu });
    useAudio.getState().playHit();
    expect(clone.volume).toBeCloseTo(0.15);
    useAudio.getState().fadeInMenuMusic();
    await vi.advanceTimersByTimeAsync(5000);
    expect(menu.volume).toBeCloseTo(0.2);
  });

  it('scales the success sound by master volume too', () => {
    const success = makeAudio();
    useAudio.setState({ masterVolume: 0.5, successSound: success });
    useAudio.getState().playSuccess();
    expect(success.volume).toBeCloseTo(0.25);
    expect(success.play).toHaveBeenCalledTimes(1);
  });

  it('applies slider changes live, saves, and sets YouTube volume', () => {
    const lobby = makeAudio({ paused: false });
    const yt = { setVolume: vi.fn() };
    useAudio.setState({ lobbyMusic: lobby, youtubePlayer: yt as never });
    useAudio.getState().setMasterVolume(0.2);
    expect(lobby.volume).toBeCloseTo(0.08);
    expect(yt.setVolume).toHaveBeenCalledWith(20);
    expect(JSON.parse(localStorage.getItem('scrum-monsters-mute-settings')!)).toEqual({
      masterVolume: 0.2,
    });
  });

  it('boss fade-in target follows a mid-fade slider change', async () => {
    vi.useFakeTimers();
    const boss = makeAudio();
    useAudio.setState({ bossMusic: boss });
    useAudio.getState().fadeInBossMusic();
    await vi.advanceTimersByTimeAsync(100);
    useAudio.getState().setMasterVolume(0.2);
    await vi.advanceTimersByTimeAsync(2000);
    expect(boss.volume).toBeCloseTo(0.12);
  });

  it('volume 0 is muted and unmuting resumes lobby music', () => {
    const lobby = makeAudio({ paused: false });
    useAudio.setState({ lobbyMusic: lobby });
    useAudio.getState().playLobbyMusic();
    useAudio.getState().setMasterVolume(0);
    expect(useAudio.getState().isMuted).toBe(true);
    expect(lobby.pause).toHaveBeenCalled();
    useAudio.getState().setMasterVolume(0.6);
    expect(useAudio.getState().isMuted).toBe(false);
    expect(lobby.play).toHaveBeenCalledTimes(2);
  });

  it('unmuting starts lobby music that was requested while muted', () => {
    const lobby = makeAudio();
    useAudio.setState({ lobbyMusic: lobby, masterVolume: 0, isMuted: true });
    useAudio.getState().playLobbyMusic();
    expect(lobby.play).not.toHaveBeenCalled();
    useAudio.getState().setMasterVolume(0.6);
    expect(lobby.play).toHaveBeenCalledTimes(1);
    expect(lobby.loop).toBe(true);
    expect(lobby.volume).toBeCloseTo(0.24);
  });

  it('unmuting does not start lobby music after it was stopped', () => {
    const lobby = makeAudio();
    useAudio.setState({ lobbyMusic: lobby, masterVolume: 0, isMuted: true });
    useAudio.getState().playLobbyMusic();
    useAudio.getState().stopLobbyMusic();
    useAudio.getState().setMasterVolume(0.6);
    expect(lobby.play).not.toHaveBeenCalled();
  });

  it('dev override mutes without touching the saved value; slider clears it', () => {
    const hit = makeAudio();
    useAudio.setState({ devMuteOverride: true, isMuted: true, hitSound: hit });
    expect(useAudio.getState().effectiveVolume()).toBe(0);
    useAudio.getState().playHit();
    expect(hit.cloneNode).not.toHaveBeenCalled();
    expect(useAudio.getState().masterVolume).toBe(0.75);
    useAudio.getState().setMasterVolume(0.5);
    expect(useAudio.getState().devMuteOverride).toBe(false);
    expect(useAudio.getState().effectiveVolume()).toBe(0.5);
  });

  it('toggleMute is the single mute and restores the last volume', () => {
    useAudio.getState().setMasterVolume(0.4);
    useAudio.getState().toggleMute();
    expect(useAudio.getState().isMuted).toBe(true);
    expect(useAudio.getState().masterVolume).toBe(0);
    useAudio.getState().toggleMute();
    expect(useAudio.getState().masterVolume).toBeCloseTo(0.4);
  });

  // Review CR-04: muting while a fade owns fadeTimer.
  it('muting during the boss fade-in silences boss music and unmuting restores it', async () => {
    vi.useFakeTimers();
    const boss = makeAudio();
    useAudio.setState({ bossMusic: boss });
    useAudio.getState().fadeInBossMusic();
    await vi.advanceTimersByTimeAsync(200);
    expect(boss.volume).toBeGreaterThan(0);
    useAudio.getState().setMasterVolume(0);
    await vi.advanceTimersByTimeAsync(2000);
    expect(boss.volume).toBe(0);
    expect(useAudio.getState().isBossMusicPlaying).toBe(true);
    useAudio.getState().setMasterVolume(0.5);
    expect(boss.volume).toBeCloseTo(0.3);
  });

  it('muting during the boss fade-out finishes it, so unmuting does not revive boss music', async () => {
    vi.useFakeTimers();
    const boss = makeAudio({ paused: false, volume: 0.45 });
    useAudio.setState({ bossMusic: boss, isBossMusicPlaying: true });
    useAudio.getState().fadeOutBossMusic();
    await vi.advanceTimersByTimeAsync(100);
    useAudio.getState().setMasterVolume(0);
    expect(boss.volume).toBe(0);
    expect(boss.pause).toHaveBeenCalled();
    expect(useAudio.getState().isBossMusicPlaying).toBe(false);
    useAudio.getState().setMasterVolume(0.5);
    await vi.advanceTimersByTimeAsync(2000);
    expect(boss.paused).toBe(true);
  });

  it('muting during a menu crossfade does not lock track switching', async () => {
    vi.useFakeTimers();
    const first = makeAudio({ paused: false, volume: 0.3 });
    const second = makeAudio();
    const third = makeAudio();
    useAudio.setState({
      menuMusic: first,
      isMenuMusicPlaying: true,
      isTransitioning: false,
      currentTrackIndex: 0,
      musicTracks: [
        { name: 'one', audio: first },
        { name: 'two', audio: second },
        { name: 'three', audio: third },
      ] as never,
    });
    useAudio.getState().switchToNextTrack();
    expect(useAudio.getState().isTransitioning).toBe(true);
    await vi.advanceTimersByTimeAsync(50); // mid fade-out
    useAudio.getState().setMasterVolume(0);
    expect(useAudio.getState().isTransitioning).toBe(false);
    expect(first.pause).toHaveBeenCalled();
    // Track switching still works (muted: switches immediately).
    useAudio.getState().switchToNextTrack();
    expect(useAudio.getState().menuMusic).toBe(second);
    expect(useAudio.getState().isTransitioning).toBe(false);
  });

  it('playYoutubeAudio sets YouTube volume after loadVideoById', () => {
    const yt = { setVolume: vi.fn(), loadVideoById: vi.fn() };
    useAudio.setState({ youtubePlayer: yt as never, masterVolume: 0.5 });
    useAudio.getState().playYoutubeAudio('abc');
    expect(yt.loadVideoById).toHaveBeenCalledWith('abc');
    expect(yt.setVolume).toHaveBeenCalledWith(50);
  });
});

// D-12: the throw splat, capped at three live clones.
describe('useAudio splat sound', () => {
  function makeSplat(play: () => Promise<void> = () => Promise.resolve()) {
    const clones: ReturnType<typeof makeSplatClone>[] = [];
    function makeSplatClone() {
      const listeners: Record<string, Array<() => void>> = {};
      return {
        volume: 1,
        play: vi.fn(play),
        addEventListener: vi.fn((type: string, fn: () => void) => {
          (listeners[type] ??= []).push(fn);
        }),
        fire: (type: string) => listeners[type]?.forEach((fn) => fn()),
      };
    }
    const cloneNode = vi.fn(() => {
      const clone = makeSplatClone();
      clones.push(clone);
      return clone;
    });
    useAudio.setState({ splatSound: { cloneNode } as unknown as HTMLAudioElement });
    return { clones, cloneNode };
  }
  const playSplat = () => useAudio.getState().playSplat();
  // The live count is module state, so every test ends the clones it started.
  const endAll = (clones: { fire: (type: string) => void }[]) =>
    clones.forEach((c) => c.fire('ended'));

  it('does nothing at effective volume 0', () => {
    const { cloneNode } = makeSplat();
    useAudio.setState({ masterVolume: 0, isMuted: true });
    playSplat();
    useAudio.setState({ masterVolume: 0.75, devMuteOverride: true });
    playSplat();
    expect(cloneNode).not.toHaveBeenCalled();
  });

  it('plays a clone at 0.35 times the effective volume', () => {
    const { clones } = makeSplat();
    useAudio.setState({ masterVolume: 0.5 });
    playSplat();
    expect(clones[0].volume).toBeCloseTo(0.175);
    expect(clones[0].play).toHaveBeenCalledTimes(1);
    endAll(clones);
  });

  it('plays at most 3 at once and frees a slot on ended', () => {
    const { clones, cloneNode } = makeSplat();
    for (let i = 0; i < 4; i++) playSplat();
    expect(cloneNode).toHaveBeenCalledTimes(3);
    clones[0].fire('ended');
    playSplat();
    expect(cloneNode).toHaveBeenCalledTimes(4);
    endAll(clones);
  });

  it('frees a slot on error, only once per clone', () => {
    const { clones, cloneNode } = makeSplat();
    for (let i = 0; i < 3; i++) playSplat();
    clones[0].fire('error');
    clones[0].fire('error');
    clones[0].fire('ended');
    playSplat();
    playSplat();
    expect(cloneNode).toHaveBeenCalledTimes(4);
    endAll(clones);
  });

  it('frees a slot when play() rejects, only once per clone', async () => {
    let reject = true;
    const { clones, cloneNode } = makeSplat(() =>
      reject ? Promise.reject(new Error('blocked')) : Promise.resolve(),
    );
    for (let i = 0; i < 3; i++) playSplat();
    await Promise.resolve();
    await Promise.resolve();
    clones.forEach((c) => c.fire('error'));
    reject = false;
    for (let i = 0; i < 4; i++) playSplat();
    expect(cloneNode).toHaveBeenCalledTimes(6);
    endAll(clones);
  });
});
