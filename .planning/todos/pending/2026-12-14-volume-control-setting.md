---
created: 2026-12-14T18:40:00.000Z
title: Add a saved volume control and default it to 75%
area: ui
files:
  - client/src/lib/stores/useAudio.tsx
  - client/src/components/ui/interface.tsx:40
  - client/src/components/ui/YoutubeAudioPlayer.tsx
---

## Problem

Feedback from the live prod game on 2026-12-14: the game is too loud and
"often scares people". The only control today is a global mute toggle
(`isMuted`, `isBossMusicMuted`, with the button in `interface.tsx`). There is
no volume slider. `useAudio.tsx` sets 22 different fixed volumes on audio
elements, from 0.3 to 0.7 for sound effects, with fades to 0.4 for menu and
lobby music and 0.6 for boss music, and every fade-in has its target
hard-coded.

## Solution

TBD. Likely shape:
1. Add a `masterVolume` (0-1) to the audio store, **default 0.75**, saved in
   localStorage (follow the existing storage-key naming;
   `legacyStorageMigration.ts` shows the pattern). Optionally split it into
   Music and Effects sliders.
2. Replace each fixed `x.volume = N` and each fade target with
   `N * masterVolume` (one helper, e.g. `scaled(0.6)`). Fade loops must compare
   against the scaled target, or they will overshoot or never finish.
3. Apply the same volume to the YouTube lobby player through its `setVolume`
   (0-100).
4. Put the slider in the HUD next to the mute button, available both in the
   lobby and in game. Changes apply live to playing audio.
5. Add a unit test that the store default is 0.75 and that the saved value
   restores.
