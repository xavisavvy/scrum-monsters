import { create } from "zustand";
import {
  scaled,
  toYoutubeVolume,
  loadAudioSettings,
  saveAudioSettings,
} from "../audio/masterVolume";
import { applyVolume, cancelFade, isFadingOut, startFade } from "../audio/fade";

// Minimal shape we actually use from the YouTube IFrame API player.
interface YouTubePlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  destroy: () => void;
  loadVideoById: (videoId: string) => void;
}

interface MusicTrack {
  name: string;
  file: string;
  audio?: HTMLAudioElement;
}

interface AudioState {
  backgroundMusic: HTMLAudioElement | null;
  menuMusic: HTMLAudioElement | null;
  lobbyMusic: HTMLAudioElement | null;
  bossMusic: HTMLAudioElement | null;
  youtubePlayer: YouTubePlayer | null;
  hitSound: HTMLAudioElement | null;
  successSound: HTMLAudioElement | null;
  buttonSelectSound: HTMLAudioElement | null;
  explosionSound: HTMLAudioElement | null;
  walkingSound: HTMLAudioElement | null;
  levelUpSound: HTMLAudioElement | null;
  splatSound: HTMLAudioElement | null;
  musicTracks: MusicTrack[];
  currentTrackIndex: number;
  isMuted: boolean; // derived: effectiveVolume() === 0
  masterVolume: number; // saved slider value (0-1)
  devMuteOverride: boolean; // session-only dev-server auto-mute
  // These mean "this track should be heard now". They stay true while the track
  // is held by mute, a hidden page or YouTube, so it can come back afterwards.
  isMenuMusicPlaying: boolean;
  isLobbyMusicPlaying: boolean;
  isBossMusicPlaying: boolean;
  isBackgroundMusicPlaying: boolean;
  isPageHidden: boolean;
  isYoutubeAudioActive: boolean;
  isWalkingSoundPlaying: boolean;
  isTransitioning: boolean;
  youtubeUrl: string;
  
  // Setter functions
  setBackgroundMusic: (music: HTMLAudioElement) => void;
  setMenuMusic: (music: HTMLAudioElement) => void;
  setLobbyMusic: (music: HTMLAudioElement) => void;
  setBossMusic: (music: HTMLAudioElement) => void;
  setYoutubePlayer: (player: YouTubePlayer | null) => void;
  setHitSound: (sound: HTMLAudioElement) => void;
  setSuccessSound: (sound: HTMLAudioElement) => void;
  setButtonSelectSound: (sound: HTMLAudioElement) => void;
  setExplosionSound: (sound: HTMLAudioElement) => void;
  setWalkingSound: (sound: HTMLAudioElement) => void;
  setLevelUpSound: (sound: HTMLAudioElement) => void;
  setSplatSound: (sound: HTMLAudioElement) => void;
  setMusicTracks: (tracks: MusicTrack[]) => void;
  setYoutubeUrl: (url: string) => void;
  
  // Control functions
  effectiveVolume: () => number;
  setMasterVolume: (v: number) => void;
  setPageHidden: (hidden: boolean) => void;
  toggleMute: () => void;
  playHit: () => void;
  playSuccess: () => void;
  playButtonSelect: () => void;
  playExplosion: () => void;
  playLevelUp: () => void;
  playSplat: () => void;
  startWalkingSound: () => void;
  stopWalkingSound: () => void;
  playMenuMusic: () => void;
  fadeInMenuMusic: () => void;
  fadeOutMenuMusic: () => void;
  stopMenuMusic: () => void;
  playBossMusic: () => void;
  fadeInBossMusic: () => void;
  fadeOutBossMusic: () => void;
  fadeOutBossMusicSlowly: () => void;
  stopBossMusic: () => void;
  playBackgroundMusic: () => void;
  stopBackgroundMusic: () => void;
  playLobbyMusic: () => void;
  /** With `owner`, stops only that element, never a newer track that replaced it. */
  stopLobbyMusic: (owner?: HTMLAudioElement) => void;
  playYoutubeAudio: (videoId: string) => void;
  stopYoutubeAudio: () => void;
  switchToNextTrack: () => void;
  getCurrentTrackName: () => string;
}

// Base volumes (before the master volume is applied)
const SFX_HIT = 0.3;
const SFX_BUTTON = 0.5;
const SFX_EXPLOSION = 0.6;
const SFX_SUCCESS = 0.5;
const SFX_LEVEL_UP = 0.7;
const SFX_SPLAT = 0.35;
const WALK = 0.3;
const MENU = 0.4;
const LOBBY = 0.4;
const BOSS = 0.6;
const BACKGROUND = 0.3;

// D-12: a burst of throws never stacks more than this many splats.
const MAX_SPLAT_SOUNDS = 3;
let liveSplatSounds = 0;

// On the dev server every page load starts muted, so music never starts
// playing in a background tab. This is a session-only override: it keeps the
// effective volume at 0 without overwriting the saved slider value, and the
// first setMasterVolume (or unmute) clears it.
// Vitest also runs with DEV=true, so its 'test' mode is excluded.
const isDevServer = import.meta.env.DEV && import.meta.env.MODE !== 'test';

const initialSettings = loadAudioSettings();

// Last non-zero master volume, restored when toggleMute unmutes.
let lastNonZeroVolume = initialSettings.masterVolume > 0 ? initialSettings.masterVolume : 0.75;

type MusicSlot = 'menu' | 'lobby' | 'boss' | 'background';

const MUSIC = {
  menu: { element: 'menuMusic', wanted: 'isMenuMusicPlaying', base: MENU },
  lobby: { element: 'lobbyMusic', wanted: 'isLobbyMusicPlaying', base: LOBBY },
  boss: { element: 'bossMusic', wanted: 'isBossMusicPlaying', base: BOSS },
  background: { element: 'backgroundMusic', wanted: 'isBackgroundMusicPlaying', base: BACKGROUND },
} as const;
const MUSIC_SLOTS = Object.keys(MUSIC) as MusicSlot[];

// Effect clones that are still sounding, with the cleanup each one needs.
const liveEffects = new Map<HTMLAudioElement, { base: number; release: () => void }>();

// A YouTube track the host started while this player couldn't hear it.
let pendingYoutubeId: string | null = null;

export const useAudio = create<AudioState>((set, get) => {
  const master = () => get().effectiveVolume();
  /** Nothing may sound while muted or while a phone has the page hidden. */
  const canSound = () => master() > 0 && !get().isPageHidden;
  /** The host's YouTube track replaces the game's own music. */
  const canPlayMusic = () => canSound() && !get().isYoutubeAudioActive;

  const setWanted = (slot: MusicSlot, wanted: boolean) => {
    if (get()[MUSIC[slot].wanted] !== wanted) set({ [MUSIC[slot].wanted]: wanted });
  };

  /** Swap a track in, silencing the one it replaces so it can't play on unreachable. */
  const replaceTrack = (slot: MusicSlot, next: HTMLAudioElement) => {
    const { element } = MUSIC[slot];
    const previous = get()[element];
    if (previous && previous !== next) {
      cancelFade(previous);
      previous.pause();
      setWanted(slot, false);
    }
    set({ [element]: next });
  };

  /** Start a track at once, or leave it marked as wanted until it can be heard. */
  const playTrack = (slot: MusicSlot, onBlocked: () => void = () => {}) => {
    const el = get()[MUSIC[slot].element];
    if (!el) return;
    setWanted(slot, true);
    if (!canPlayMusic()) return;
    cancelFade(el);
    el.loop = true;
    applyVolume(el, MUSIC[slot].base, master());
    el.play().catch(onBlocked); // a blocked play is non-critical
  };

  const stopTrack = (slot: MusicSlot, rewind = true) => {
    const el = get()[MUSIC[slot].element];
    if (!el) return;
    cancelFade(el);
    el.pause();
    if (rewind) el.currentTime = 0;
    setWanted(slot, false);
  };

  const fadeOutTrack = (slot: MusicSlot, durationMs: number) => {
    const el = get()[MUSIC[slot].element];
    if (!el) return;
    if (el.paused) {
      stopTrack(slot, false);
      return;
    }
    startFade(el, {
      base: MUSIC[slot].base,
      master,
      to: 0,
      durationMs,
      stopsTrack: true,
      onDone: () => stopTrack(slot, false),
    });
  };

  /** Pause the game's own music. A track that was fading out is finished instead. */
  const holdMusic = () => {
    for (const slot of MUSIC_SLOTS) {
      const el = get()[MUSIC[slot].element];
      if (!el) continue;
      if (isFadingOut(el)) setWanted(slot, false);
      cancelFade(el);
      el.pause();
    }
    set({ isTransitioning: false });
  };

  /** Pause everything: music, effects, footsteps and YouTube. */
  const holdAll = () => {
    holdMusic();
    for (const [clone, { release }] of [...liveEffects]) {
      clone.pause();
      release();
    }
    const { walkingSound, isWalkingSoundPlaying, youtubePlayer, isYoutubeAudioActive } = get();
    if (walkingSound && isWalkingSoundPlaying) walkingSound.pause();
    if (youtubePlayer && isYoutubeAudioActive) youtubePlayer.pauseVideo();
  };

  /** Bring back whatever should be heard now, which may differ from what was paused. */
  const resumeAll = (onBlocked?: () => void) => {
    if (!canSound()) return;
    const { walkingSound, isWalkingSoundPlaying, youtubePlayer, isYoutubeAudioActive } = get();
    if (walkingSound && isWalkingSoundPlaying) walkingSound.play().catch(() => {});
    if (youtubePlayer && isYoutubeAudioActive) {
      if (pendingYoutubeId) {
        youtubePlayer.loadVideoById(pendingYoutubeId);
        youtubePlayer.setVolume(toYoutubeVolume(master()));
        pendingYoutubeId = null;
      } else {
        youtubePlayer.playVideo();
      }
      return;
    }
    for (const slot of MUSIC_SLOTS) {
      const el = get()[MUSIC[slot].element];
      if (el?.paused && get()[MUSIC[slot].wanted]) playTrack(slot, onBlocked);
    }
  };

  /** Play a clone, so the same effect can overlap itself, and follow the slider until it ends. */
  const playEffect = (sound: HTMLAudioElement | null, base: number, onRelease?: () => void) => {
    if (!sound || !canSound()) return;
    const clone = sound.cloneNode() as HTMLAudioElement;
    // A clone can report its end more than once (error plus a rejected play()).
    const release = () => {
      if (liveEffects.delete(clone)) onRelease?.();
    };
    clone.volume = scaled(base, master());
    liveEffects.set(clone, { base, release });
    clone.addEventListener('ended', release);
    clone.addEventListener('error', release);
    clone.play().catch(release);
  };

  return {
  backgroundMusic: null,
  menuMusic: null,
  lobbyMusic: null,
  bossMusic: null,
  youtubePlayer: null,
  hitSound: null,
  successSound: null,
  buttonSelectSound: null,
  explosionSound: null,
  walkingSound: null,
  levelUpSound: null,
  splatSound: null,
  musicTracks: [],
  currentTrackIndex: 0,
  isMuted: isDevServer || initialSettings.masterVolume === 0,
  masterVolume: initialSettings.masterVolume,
  devMuteOverride: isDevServer,
  isMenuMusicPlaying: false,
  isLobbyMusicPlaying: false,
  isBossMusicPlaying: false,
  isBackgroundMusicPlaying: false,
  isPageHidden: false,
  isYoutubeAudioActive: false,
  isWalkingSoundPlaying: false,
  isTransitioning: false,
  youtubeUrl: '',

  setBackgroundMusic: (music: HTMLAudioElement) => replaceTrack('background', music),
  setMenuMusic: (music: HTMLAudioElement) => replaceTrack('menu', music),
  setLobbyMusic: (music: HTMLAudioElement) => replaceTrack('lobby', music),
  setBossMusic: (music: HTMLAudioElement) => replaceTrack('boss', music),
  setYoutubePlayer: (player) => {
    set({ youtubePlayer: player });
    if (!player && get().isYoutubeAudioActive) {
      // The player is gone, so its track can't hold the game's music any more.
      pendingYoutubeId = null;
      set({ isYoutubeAudioActive: false });
      resumeAll();
    }
  },
  setHitSound: (sound: HTMLAudioElement) => set({ hitSound: sound }),
  setSuccessSound: (sound: HTMLAudioElement) => set({ successSound: sound }),
  setButtonSelectSound: (sound: HTMLAudioElement) => set({ buttonSelectSound: sound }),
  setExplosionSound: (sound: HTMLAudioElement) => set({ explosionSound: sound }),
  setWalkingSound: (sound: HTMLAudioElement) => set({ walkingSound: sound }),
  setLevelUpSound: (sound: HTMLAudioElement) => set({ levelUpSound: sound }),
  setSplatSound: (sound: HTMLAudioElement) => set({ splatSound: sound }),
  setMusicTracks: (tracks) => set({ musicTracks: tracks }),
  setYoutubeUrl: (url) => set({ youtubeUrl: url }),
  
  effectiveVolume: () => {
    const { devMuteOverride, masterVolume } = get();
    return devMuteOverride ? 0 : masterVolume;
  },

  setMasterVolume: (v: number) => {
    const prevEffective = get().effectiveVolume();
    const volume = scaled(1, v); // clamp (NaN -> default)
    set({ masterVolume: volume, devMuteOverride: false, isMuted: volume === 0 });
    if (volume > 0) lastNonZeroVolume = volume;
    saveAudioSettings({ masterVolume: volume });

    // Apply live to everything that can be sounding; a running fade keeps its level.
    for (const slot of MUSIC_SLOTS) {
      const el = get()[MUSIC[slot].element];
      if (el) applyVolume(el, MUSIC[slot].base, volume);
    }
    liveEffects.forEach(({ base }, clone) => {
      clone.volume = scaled(base, volume);
    });
    const { walkingSound, successSound, youtubePlayer } = get();
    if (walkingSound) walkingSound.volume = scaled(WALK, volume);
    if (successSound) successSound.volume = scaled(SFX_SUCCESS, volume);
    if (youtubePlayer) youtubePlayer.setVolume(toYoutubeVolume(volume));

    // Crossing 0 really pauses: iPhones ignore volume, so volume 0 alone is not silence.
    if (prevEffective > 0 && volume === 0) holdAll();
    else if (prevEffective === 0 && volume > 0) resumeAll();
  },

  setPageHidden: (hidden: boolean) => {
    if (get().isPageHidden === hidden) return;
    set({ isPageHidden: hidden });
    if (hidden) {
      holdAll();
      return;
    }
    // A phone may refuse to start sound without a tap; try once more on the next one.
    let waiting = false;
    resumeAll(() => {
      if (waiting) return;
      waiting = true;
      document.addEventListener('pointerdown', () => resumeAll(), { once: true });
    });
  },

  // THE mute for all music and sound (revised D-13): 0 <-> last non-zero volume
  toggleMute: () => {
    if (get().effectiveVolume() > 0) {
      get().setMasterVolume(0);
    } else {
      get().setMasterVolume(lastNonZeroVolume);
    }
  },

  playHit: () => playEffect(get().hitSound, SFX_HIT),

  playSplat: () => {
    if (!get().splatSound || !canSound() || liveSplatSounds >= MAX_SPLAT_SOUNDS) return;
    liveSplatSounds++;
    playEffect(get().splatSound, SFX_SPLAT, () => {
      liveSplatSounds--;
    });
  },

  playSuccess: () => {
    const { successSound } = get();
    if (successSound) {
      if (!canSound()) return;

      successSound.currentTime = 0;
      successSound.volume = scaled(SFX_SUCCESS, get().effectiveVolume());
      successSound.play().catch(() => {
        // Success sound play prevented - non-critical, silently ignore
      });
    }
  },
  
  playButtonSelect: () => playEffect(get().buttonSelectSound, SFX_BUTTON),

  playExplosion: () => playEffect(get().explosionSound, SFX_EXPLOSION),

  playLevelUp: () => playEffect(get().levelUpSound, SFX_LEVEL_UP),

  startWalkingSound: () => {
    const { walkingSound, isWalkingSoundPlaying } = get();
    if (walkingSound && canSound() && !isWalkingSoundPlaying) {
      walkingSound.loop = true;
      walkingSound.volume = scaled(WALK, get().effectiveVolume());
      walkingSound.currentTime = 0;
      walkingSound.play().then(() => {
        set({ isWalkingSoundPlaying: true });
      }).catch(() => {
        // Walking sound play prevented - non-critical, silently ignore
      });
    }
  },

  stopWalkingSound: () => {
    const { walkingSound, isWalkingSoundPlaying } = get();
    if (walkingSound && isWalkingSoundPlaying) {
      walkingSound.pause();
      walkingSound.currentTime = 0;
      set({ isWalkingSoundPlaying: false });
    }
  },
  
  playMenuMusic: () => playTrack('menu'),

  fadeInMenuMusic: () => {
    const { menuMusic } = get();
    if (!menuMusic) return;
    if (!canPlayMusic()) {
      set({ isMenuMusicPlaying: true }); // starts once it can be heard
      return;
    }
    menuMusic.loop = true;
    cancelFade(menuMusic, 0);
    startFade(menuMusic, { base: MENU, master, to: 1, durationMs: 2000 });
    menuMusic.play().then(() => {
      // Only set playing state after successful play. A track replaced meanwhile doesn't count.
      if (get().menuMusic === menuMusic) set({ isMenuMusicPlaying: true });
    }).catch(() => {
      // Replaced, or already started again: this old attempt no longer matters
      if (get().menuMusic !== menuMusic || !menuMusic.paused) return;
      cancelFade(menuMusic);
      // Refused by the browser: not playing. Paused by a hold: still wanted afterwards.
      set({ isMenuMusicPlaying: !canPlayMusic() });
    });
  },

  fadeOutMenuMusic: () => {
    set({ isTransitioning: false }); // this fade replaces a running crossfade
    fadeOutTrack('menu', 1000);
  },

  stopMenuMusic: () => {
    set({ isTransitioning: false });
    stopTrack('menu');
  },

  switchToNextTrack: () => {
    const { musicTracks, currentTrackIndex, isMenuMusicPlaying, isTransitioning, menuMusic } = get();
    if (musicTracks.length === 0 || isTransitioning) return;

    const nextIndex = (currentTrackIndex + 1) % musicTracks.length;
    const next = musicTracks[nextIndex].audio;
    if (!next) return;

    const swap = () => {
      if (menuMusic) {
        cancelFade(menuMusic);
        menuMusic.pause();
        menuMusic.currentTime = 0;
      }
      next.loop = true;
      set({ menuMusic: next, currentTrackIndex: nextIndex });
    };

    if (!menuMusic || !isMenuMusicPlaying || !canPlayMusic()) {
      swap(); // nothing audible to fade
      return;
    }

    // Crossfade: the old track out, then the new one in
    set({ isTransitioning: true });
    startFade(menuMusic, {
      base: MENU,
      master,
      to: 0,
      durationMs: 250,
      onDone: () => {
        swap();
        cancelFade(next, 0);
        startFade(next, {
          base: MENU,
          master,
          to: 1,
          durationMs: 1000,
          onDone: () => set({ isTransitioning: false }),
        });
        next.play().catch(() => {
          if (get().menuMusic !== next || !next.paused) return;
          cancelFade(next);
          set({ isTransitioning: false, isMenuMusicPlaying: !canPlayMusic() });
        });
      },
    });
  },

  getCurrentTrackName: () => {
    const { musicTracks, currentTrackIndex } = get();
    if (musicTracks.length > 0 && musicTracks[currentTrackIndex]) {
      return musicTracks[currentTrackIndex].name;
    }
    return 'Unknown Track';
  },

  playBossMusic: () => playTrack('boss'),

  fadeInBossMusic: () => {
    const { bossMusic, isBossMusicPlaying } = get();
    if (!bossMusic) return;
    // Don't restart if already playing
    if (isBossMusicPlaying && !bossMusic.paused && !isFadingOut(bossMusic)) return;

    set({ isBossMusicPlaying: true });
    if (!canPlayMusic()) return; // starts when unmuted, visible or YouTube stops

    bossMusic.loop = true;
    cancelFade(bossMusic, 0);
    startFade(bossMusic, { base: BOSS, master, to: 1, durationMs: 600 });
    bossMusic.play().catch(() => {
      // Refused by the browser: not playing. Paused by a hold or a stop: already recorded.
      if (canPlayMusic() && bossMusic.paused) set({ isBossMusicPlaying: false });
    });
  },

  fadeOutBossMusic: () => fadeOutTrack('boss', 600),

  fadeOutBossMusicSlowly: () => fadeOutTrack('boss', 5000),

  stopBossMusic: () => {
    const { youtubePlayer, isYoutubeAudioActive } = get();
    stopTrack('boss');
    if (isYoutubeAudioActive && youtubePlayer) {
      youtubePlayer.stopVideo();
      pendingYoutubeId = null;
      set({ isYoutubeAudioActive: false });
      resumeAll();
    }
  },

  playYoutubeAudio: (videoId: string) => {
    const { youtubePlayer } = get();
    if (!youtubePlayer || !videoId) return;

    holdMusic();
    set({ isYoutubeAudioActive: true });
    if (!canSound()) {
      pendingYoutubeId = videoId;
      return;
    }
    pendingYoutubeId = null;
    youtubePlayer.loadVideoById(videoId);
    youtubePlayer.setVolume(toYoutubeVolume(master()));
  },

  playBackgroundMusic: () => playTrack('background'),

  stopBackgroundMusic: () => stopTrack('background'),

  playLobbyMusic: () => playTrack('lobby'),

  stopLobbyMusic: (owner) => {
    if (owner && owner !== get().lobbyMusic) {
      cancelFade(owner);
      owner.pause();
      return;
    }
    stopTrack('lobby');
  },

  stopYoutubeAudio: () => {
    const { youtubePlayer } = get();
    if (!youtubePlayer) return;
    youtubePlayer.stopVideo();
    pendingYoutubeId = null;
    set({ isYoutubeAudioActive: false, youtubeUrl: '' }); // Clear URL here
    resumeAll(); // the track that belongs to the current screen, if any
  },
  };
});
