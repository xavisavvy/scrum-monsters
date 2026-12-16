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
  return { volume: 1, play: vi.fn(() => Promise.resolve()) };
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
    youtubePlayer: null,
    fadeTimer: null,
    isMenuMusicPlaying: false,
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
    clearInterval(useAudio.getState().fadeTimer as unknown as number);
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
    useAudio.getState().setMasterVolume(0);
    expect(useAudio.getState().isMuted).toBe(true);
    expect(lobby.pause).toHaveBeenCalled();
    lobby.currentTime = 5;
    useAudio.getState().setMasterVolume(0.6);
    expect(useAudio.getState().isMuted).toBe(false);
    expect(lobby.play).toHaveBeenCalled();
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

  it('playYoutubeAudio sets YouTube volume after loadVideoById', () => {
    const yt = { setVolume: vi.fn(), loadVideoById: vi.fn() };
    useAudio.setState({ youtubePlayer: yt as never, masterVolume: 0.5 });
    useAudio.getState().playYoutubeAudio('abc');
    expect(yt.loadVideoById).toHaveBeenCalledWith('abc');
    expect(yt.setVolume).toHaveBeenCalledWith(50);
  });
});
