import { create } from "zustand";
import {
  scaled,
  toYoutubeVolume,
  loadAudioSettings,
  saveAudioSettings,
} from "../audio/masterVolume";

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
  isMenuMusicPlaying: boolean;
  isBossMusicPlaying: boolean;
  isYoutubeAudioActive: boolean;
  isWalkingSoundPlaying: boolean;
  fadeTimer: NodeJS.Timeout | null;
  isTransitioning: boolean;
  youtubeUrl: string;
  
  // Setter functions
  setBackgroundMusic: (music: HTMLAudioElement) => void;
  setMenuMusic: (music: HTMLAudioElement) => void;
  setLobbyMusic: (music: HTMLAudioElement) => void;
  setBossMusic: (music: HTMLAudioElement) => void;
  setYoutubePlayer: (player: YouTubePlayer) => void;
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
  stopLobbyMusic: () => void;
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
// True while fadeOutBossMusic's interval owns fadeTimer. A mute that cancels that interval
// finishes the fade-out itself (pause), so unmuting can't bring back post-battle boss music.
let bossFadingOut = false;
// True between playLobbyMusic and stopLobbyMusic, even while muted. playLobbyMusic
// skips play() at volume 0, so without this an unmute after a muted start would
// leave the lobby/tavern track (and a whole Simple session) silent.
let lobbyMusicWanted = false;

export const useAudio = create<AudioState>((set, get) => ({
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
  isBossMusicPlaying: false,
  isYoutubeAudioActive: false,
  isWalkingSoundPlaying: false,
  fadeTimer: null,
  isTransitioning: false,
  youtubeUrl: '',

  setBackgroundMusic: (music: HTMLAudioElement) => set({ backgroundMusic: music }),
  setMenuMusic: (music: HTMLAudioElement) => set({ menuMusic: music }),
  setLobbyMusic: (music: HTMLAudioElement) => set({ lobbyMusic: music }),
  setBossMusic: (music: HTMLAudioElement) => set({ bossMusic: music }),
  setYoutubePlayer: (player) => set({ youtubePlayer: player }),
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

    const {
      menuMusic, lobbyMusic, bossMusic, backgroundMusic, walkingSound,
      isWalkingSoundPlaying, youtubePlayer, fadeTimer, isBossMusicPlaying, isYoutubeAudioActive,
    } = get();

    // Apply live to playing audio. Menu and boss music are skipped while a
    // fade owns them; the fade ticks read the new target themselves.
    if (!fadeTimer) {
      if (menuMusic) menuMusic.volume = scaled(MENU, volume);
      if (bossMusic) bossMusic.volume = scaled(BOSS, volume);
    }
    if (lobbyMusic) lobbyMusic.volume = scaled(LOBBY, volume);
    if (backgroundMusic) backgroundMusic.volume = scaled(BACKGROUND, volume);
    if (walkingSound) walkingSound.volume = scaled(WALK, volume);

    if (youtubePlayer) {
      youtubePlayer.setVolume(toYoutubeVolume(volume));
    }

    // Crossing the 0 boundary pauses or resumes, as the old mute toggle did
    if (prevEffective > 0 && volume === 0) {
      if (fadeTimer) {
        // The cancelled fade was the only code that would have applied the new target (0)
        // and, for a menu crossfade, the only code that resets isTransitioning (Review CR-04).
        clearInterval(fadeTimer);
        set({ fadeTimer: null, isTransitioning: false });
      }
      if (menuMusic) {
        menuMusic.volume = 0;
        menuMusic.pause();
        set({ isMenuMusicPlaying: false });
      }
      if (bossMusic) {
        bossMusic.volume = 0;
        if (bossFadingOut) {
          // Finish the cancelled fade-out; isBossMusicPlaying otherwise stays set so
          // unmuting mid-battle restores the music.
          bossMusic.pause();
          set({ isBossMusicPlaying: false });
        }
      }
      bossFadingOut = false;
      if (lobbyMusic) lobbyMusic.pause();
      if (walkingSound && isWalkingSoundPlaying) walkingSound.pause();
    } else if (prevEffective === 0 && volume > 0) {
      if (menuMusic) {
        const wasPlaying = !menuMusic.paused || menuMusic.currentTime > 0;
        if (wasPlaying) {
          menuMusic.play().catch(() => {
            // Menu music play prevented - non-critical, silently ignore
          });
          set({ isMenuMusicPlaying: true });
        }
      }
      if (lobbyMusic) {
        const wasPlaying = !lobbyMusic.paused || lobbyMusic.currentTime > 0;
        if (wasPlaying || lobbyMusicWanted) {
          lobbyMusic.loop = true;
          lobbyMusic.play().catch(() => {
            // Lobby music play prevented - non-critical, silently ignore
          });
        }
      }
      if (walkingSound && isWalkingSoundPlaying) {
        walkingSound.play().catch(() => {
          // Walking sound play prevented - non-critical, silently ignore
        });
      }
      // Restart boss music if unmuting during a battle
      const isInBattle = typeof document !== 'undefined' && document.querySelector('[data-game-phase="battle"]');
      if (bossMusic && !isBossMusicPlaying && !isYoutubeAudioActive && isInBattle) {
        get().fadeInBossMusic();
      }
    }
  },

  // THE mute for all music and sound (revised D-13): 0 <-> last non-zero volume
  toggleMute: () => {
    if (get().effectiveVolume() > 0) {
      get().setMasterVolume(0);
    } else {
      get().setMasterVolume(lastNonZeroVolume);
    }
  },

  playHit: () => {
    const { hitSound } = get();
    if (hitSound) {
      // If sound is muted, don't play anything
      if (get().effectiveVolume() === 0) {
        return;
      }
      
      // Clone the sound to allow overlapping playback
      const soundClone = hitSound.cloneNode() as HTMLAudioElement;
      soundClone.volume = scaled(SFX_HIT, get().effectiveVolume());
      soundClone.play().catch(() => {
        // Hit sound play prevented - non-critical, silently ignore
      });
    }
  },
  
  playSplat: () => {
    const { splatSound } = get();
    if (!splatSound || get().effectiveVolume() === 0) return;
    if (liveSplatSounds >= MAX_SPLAT_SOUNDS) return;

    const soundClone = splatSound.cloneNode() as HTMLAudioElement;
    soundClone.volume = scaled(SFX_SPLAT, get().effectiveVolume());
    liveSplatSounds++;
    // A clone can report its end more than once (error plus a rejected play()).
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      liveSplatSounds--;
    };
    soundClone.addEventListener('ended', release);
    soundClone.addEventListener('error', release);
    soundClone.play().catch(release);
  },

  playSuccess: () => {
    const { successSound } = get();
    if (successSound) {
      // If sound is muted, don't play anything
      if (get().effectiveVolume() === 0) {
        return;
      }
      
      successSound.currentTime = 0;
      successSound.volume = scaled(SFX_SUCCESS, get().effectiveVolume());
      successSound.play().catch(() => {
        // Success sound play prevented - non-critical, silently ignore
      });
    }
  },
  
  playButtonSelect: () => {
    const { buttonSelectSound } = get();
    if (buttonSelectSound) {
      // If sound is muted, don't play anything
      if (get().effectiveVolume() === 0) {
        return;
      }
      
      // Clone the sound to allow overlapping playback
      const soundClone = buttonSelectSound.cloneNode() as HTMLAudioElement;
      soundClone.volume = scaled(SFX_BUTTON, get().effectiveVolume());
      soundClone.play().catch(() => {
        // Button select sound play prevented - non-critical, silently ignore
      });
    }
  },

  playExplosion: () => {
    const { explosionSound } = get();
    if (explosionSound) {
      // If sound is muted, don't play anything
      if (get().effectiveVolume() === 0) {
        return;
      }

      // Clone the sound to allow overlapping playback
      const soundClone = explosionSound.cloneNode() as HTMLAudioElement;
      soundClone.volume = scaled(SFX_EXPLOSION, get().effectiveVolume());
      soundClone.play().catch(() => {
        // Explosion sound play prevented - non-critical, silently ignore
      });
    }
  },

  playLevelUp: () => {
    const { levelUpSound } = get();
    if (levelUpSound) {
      // If sound is muted, don't play anything
      if (get().effectiveVolume() === 0) {
        return;
      }

      // Clone the sound to allow overlapping playback
      const soundClone = levelUpSound.cloneNode() as HTMLAudioElement;
      soundClone.volume = scaled(SFX_LEVEL_UP, get().effectiveVolume());
      soundClone.play().catch(() => {
        // Level-up sound play prevented - non-critical, silently ignore
      });
    }
  },

  startWalkingSound: () => {
    const { walkingSound, isWalkingSoundPlaying } = get();
    if (walkingSound && get().effectiveVolume() > 0 && !isWalkingSoundPlaying) {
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
  
  playMenuMusic: () => {
    const { menuMusic } = get();
    if (menuMusic && get().effectiveVolume() > 0) {
      menuMusic.loop = true;
      menuMusic.volume = scaled(MENU, get().effectiveVolume());
      menuMusic.play().catch(() => {
        // Menu music play prevented - non-critical, silently ignore
      });
      set({ isMenuMusicPlaying: true });
    }
  },
  
  fadeInMenuMusic: () => {
    const { menuMusic, fadeTimer } = get();
    if (menuMusic && get().effectiveVolume() > 0) {
      // Clear any existing fade timer
      if (fadeTimer) {
        clearInterval(fadeTimer);
      }
      
      menuMusic.loop = true;
      menuMusic.volume = 0;
      
      menuMusic.play().then(() => {
        // Only set playing state after successful play
        set({ isMenuMusicPlaying: true });
        
        // Fade in over 2 seconds (40 intervals * 50ms = 2000ms)
        // 0.4 target volume / 40 intervals = 0.01 increment per interval
        const fadeInterval = setInterval(() => {
          const target = scaled(MENU, get().effectiveVolume());
          if (menuMusic.volume < target) {
            menuMusic.volume = Math.min(target, menuMusic.volume + 0.01);
          } else {
            menuMusic.volume = Math.min(menuMusic.volume, target);
            clearInterval(fadeInterval);
            set({ fadeTimer: null });
          }
        }, 50); // Update every 50ms for smooth fade

        set({ fadeTimer: fadeInterval });
      }).catch(() => {
        // Menu music play prevented - non-critical, silently ignore
        set({ fadeTimer: null });
      });
    }
  },
  
  fadeOutMenuMusic: () => {
    const { menuMusic, fadeTimer } = get();
    if (menuMusic) {
      // Clear any existing fade timer
      if (fadeTimer) {
        clearInterval(fadeTimer);
      }
      
      // Fade out over 1 second (20 intervals * 50ms = 1000ms)
      // Start from current volume, decrement by 0.02 per interval
      const fadeInterval = setInterval(() => {
        if (menuMusic.volume > 0) {
          menuMusic.volume = Math.max(0, menuMusic.volume - 0.02);
        } else {
          clearInterval(fadeInterval);
          menuMusic.pause();
          set({ isMenuMusicPlaying: false, fadeTimer: null });
        }
      }, 50); // Update every 50ms for smooth fade
      
      set({ fadeTimer: fadeInterval });
    }
  },
  
  stopMenuMusic: () => {
    const { menuMusic, fadeTimer } = get();
    if (menuMusic) {
      // Clear any running fade timer
      if (fadeTimer) {
        clearInterval(fadeTimer);
        set({ fadeTimer: null });
      }
      
      menuMusic.pause();
      menuMusic.currentTime = 0;
      set({ isMenuMusicPlaying: false });
    }
  },
  
  switchToNextTrack: () => {
    const { musicTracks, currentTrackIndex, isMenuMusicPlaying, fadeTimer, isTransitioning } = get();
    
    if (musicTracks.length === 0 || isTransitioning) return;
    
    // Set transitioning flag to prevent multiple switches
    set({ isTransitioning: true });
    
    const currentMusic = get().menuMusic;
    const nextIndex = (currentTrackIndex + 1) % musicTracks.length;
    const nextTrack = musicTracks[nextIndex];
    
    if (!nextTrack.audio) {
      set({ isTransitioning: false });
      return;
    }
    
    // If music is playing, fade out current track first
    if (currentMusic && isMenuMusicPlaying && get().effectiveVolume() > 0) {
      // Clear any existing fade timer
      if (fadeTimer) {
        clearInterval(fadeTimer);
        set({ fadeTimer: null });
      }
      
      // Crossfade: fade out current track
      const fadeOutInterval = setInterval(() => {
        if (currentMusic.volume > 0) {
          currentMusic.volume = Math.max(0, currentMusic.volume - 0.04); // Faster fade-out
        } else {
          clearInterval(fadeOutInterval);
          
          // Now switch to new track
          currentMusic.pause();
          currentMusic.currentTime = 0;
          
          // Set new track with volume 0
          nextTrack.audio!.volume = 0;
          nextTrack.audio!.loop = true;
          
          set({ 
            menuMusic: nextTrack.audio!, 
            currentTrackIndex: nextIndex,
            isMenuMusicPlaying: false,
            fadeTimer: null
          });
          
          // Fade in new track
          nextTrack.audio!.play().then(() => {
            set({ isMenuMusicPlaying: true });
            
            const fadeInInterval = setInterval(() => {
              const target = scaled(MENU, get().effectiveVolume());
              if (nextTrack.audio!.volume < target) {
                nextTrack.audio!.volume = Math.min(target, nextTrack.audio!.volume + 0.02);
              } else {
                nextTrack.audio!.volume = Math.min(nextTrack.audio!.volume, target);
                clearInterval(fadeInInterval);
                set({ fadeTimer: null, isTransitioning: false });
              }
            }, 50);
            
            set({ fadeTimer: fadeInInterval });
          }).catch(() => {
            // Track switch play prevented - non-critical, silently ignore
            set({ isTransitioning: false, fadeTimer: null });
          });
        }
      }, 25); // Faster fade-out for crossfade
      
      set({ fadeTimer: fadeOutInterval });
    } else {
      // Not playing, just switch tracks immediately
      if (currentMusic) {
        currentMusic.pause();
        currentMusic.currentTime = 0;
      }
      
      // Ensure new track starts at volume 0
      nextTrack.audio.volume = 0;
      nextTrack.audio.loop = true;
      
      set({ 
        menuMusic: nextTrack.audio, 
        currentTrackIndex: nextIndex,
        isMenuMusicPlaying: false,
        isTransitioning: false
      });
    }
  },
  
  getCurrentTrackName: () => {
    const { musicTracks, currentTrackIndex } = get();
    if (musicTracks.length > 0 && musicTracks[currentTrackIndex]) {
      return musicTracks[currentTrackIndex].name;
    }
    return 'Unknown Track';
  },

  playBossMusic: () => {
    const { bossMusic } = get();
    if (bossMusic && get().effectiveVolume() > 0) {
      bossMusic.loop = true;
      bossMusic.volume = scaled(BOSS, get().effectiveVolume());
      bossMusic.play().catch(() => {
        // Boss music play prevented - non-critical, silently ignore
      });
      set({ isBossMusicPlaying: true });
    }
  },

  fadeInBossMusic: () => {
    const { bossMusic, isYoutubeAudioActive, isBossMusicPlaying, fadeTimer } = get();

    // Don't play boss music if YouTube music is already active
    if (isYoutubeAudioActive) {
      return;
    }

    // Don't restart if already playing
    if (isBossMusicPlaying && bossMusic && !bossMusic.paused) {
      return;
    }
    
    // Clear any existing fade timer to prevent conflicts during rapid phase changes
    if (fadeTimer) {
      clearInterval(fadeTimer);
      set({ fadeTimer: null });
    }
    bossFadingOut = false;
    
    if (bossMusic && get().effectiveVolume() > 0) {
      bossMusic.volume = 0;
      bossMusic.loop = true;
      bossMusic.play().catch(() => {
        // Boss music fade in prevented - non-critical, silently ignore
        set({ isBossMusicPlaying: false, fadeTimer: null });
        return;
      });
      
      set({ isBossMusicPlaying: true });
      
      // Fade in over 1 second with cleanup tracking
      const fadeInInterval = setInterval(() => {
        const { bossMusic: currentMusic } = get(); // Get fresh reference
        const target = scaled(BOSS, get().effectiveVolume());
        if (currentMusic && currentMusic.volume < target) {
          currentMusic.volume = Math.min(currentMusic.volume + 0.05, target);
        } else {
          if (currentMusic) currentMusic.volume = Math.min(currentMusic.volume, target);
          clearInterval(fadeInInterval);
          set({ fadeTimer: null });
        }
      }, 50);
      
      set({ fadeTimer: fadeInInterval });
    }
  },

  fadeOutBossMusic: () => {
    const { bossMusic, fadeTimer } = get();
    
    // Clear any existing fade timer to prevent conflicts
    if (fadeTimer) {
      clearInterval(fadeTimer);
      set({ fadeTimer: null });
    }
    bossFadingOut = false;
    
    if (bossMusic && !bossMusic.paused) {
      bossFadingOut = true;
      const fadeOutInterval = setInterval(() => {
        const { bossMusic: currentMusic } = get(); // Get fresh reference
        if (currentMusic && currentMusic.volume > 0.05) {
          currentMusic.volume = Math.max(currentMusic.volume - 0.05, 0);
        } else {
          if (currentMusic) {
            currentMusic.pause();
            currentMusic.volume = scaled(BOSS, get().effectiveVolume()); // Reset volume for next play
          }
          set({ isBossMusicPlaying: false, fadeTimer: null });
          bossFadingOut = false;
          clearInterval(fadeOutInterval);
        }
      }, 50);
      
      set({ fadeTimer: fadeOutInterval });
    }
  },

  fadeOutBossMusicSlowly: () => {
    const { bossMusic } = get();
    if (bossMusic && !bossMusic.paused) {
      const startVolume = bossMusic.volume;
      const fadeOutInterval = setInterval(() => {
        if (bossMusic.volume > 0.01) {
          // Fade over 5000ms: decrement by (startVolume / 100) every 50ms
          bossMusic.volume = Math.max(bossMusic.volume - (startVolume / 100), 0);
        } else {
          bossMusic.pause();
          bossMusic.volume = scaled(BOSS, get().effectiveVolume()); // Reset volume for next play
          set({ isBossMusicPlaying: false });
          clearInterval(fadeOutInterval);
        }
      }, 50); // 50ms * 100 steps = 5000ms = 5 seconds
    }
  },

  stopBossMusic: () => {
    const { bossMusic, youtubePlayer, isYoutubeAudioActive, fadeTimer } = get();
    
    // Clear any fade timers to prevent DOM manipulation conflicts
    if (fadeTimer) {
      clearInterval(fadeTimer);
      set({ fadeTimer: null });
    }
    
    if (isYoutubeAudioActive && youtubePlayer) {
      youtubePlayer.stopVideo();
      set({ isYoutubeAudioActive: false });
    }
    
    if (bossMusic) {
      bossMusic.pause();
      bossMusic.currentTime = 0;
      set({ isBossMusicPlaying: false });
    }
  },

  playYoutubeAudio: (videoId: string) => {
    const { youtubePlayer, bossMusic, isBossMusicPlaying } = get();
    
    if (get().effectiveVolume() === 0) return;
    
    // Explicitly pause boss music if playing
    if (bossMusic && isBossMusicPlaying) {
      bossMusic.pause();
      set({ isBossMusicPlaying: false });
    }

    if (youtubePlayer && videoId) {
      youtubePlayer.loadVideoById(videoId);
      youtubePlayer.setVolume(toYoutubeVolume(get().effectiveVolume()));
      set({ isYoutubeAudioActive: true });
    }
  },

  playBackgroundMusic: () => {
    const { backgroundMusic } = get();
    if (backgroundMusic && get().effectiveVolume() > 0) {
      backgroundMusic.loop = true;
      backgroundMusic.volume = scaled(BACKGROUND, get().effectiveVolume());
      backgroundMusic.play().catch(() => {
        // Background music play prevented - non-critical, silently ignore
      });
    }
  },

  stopBackgroundMusic: () => {
    const { backgroundMusic } = get();
    if (backgroundMusic) {
      backgroundMusic.pause();
      backgroundMusic.currentTime = 0;
    }
  },

  playLobbyMusic: () => {
    const { lobbyMusic } = get();
    lobbyMusicWanted = !!lobbyMusic;
    if (lobbyMusic && get().effectiveVolume() > 0) {
      lobbyMusic.loop = true;
      lobbyMusic.volume = scaled(LOBBY, get().effectiveVolume());
      lobbyMusic.play().catch(() => {
        // Lobby music play prevented - non-critical, silently ignore
      });
    }
  },

  stopLobbyMusic: () => {
    const { lobbyMusic } = get();
    lobbyMusicWanted = false;
    if (lobbyMusic) {
      lobbyMusic.pause();
      lobbyMusic.currentTime = 0;
    }
  },

  stopYoutubeAudio: () => {
    const { youtubePlayer, bossMusic } = get();
    if (youtubePlayer) {
      youtubePlayer.stopVideo();
      set({ isYoutubeAudioActive: false, youtubeUrl: '' }); // Clear URL here

      // Resume boss music only if we're in battle and music isn't muted
      const { isBossMusicPlaying } = get();
      
      // Check if we're in battle phase (basic check - could be enhanced)
      const currentLobby = document.querySelector('[data-game-phase="battle"]');
      const isInBattle = !!currentLobby;
      
      if (bossMusic && get().effectiveVolume() > 0 && !isBossMusicPlaying && isInBattle) {
        bossMusic.play().catch(() => {
          // Boss music play prevented - non-critical, silently ignore
        });
        set({ isBossMusicPlaying: true });
      }
    }
  }
}));
