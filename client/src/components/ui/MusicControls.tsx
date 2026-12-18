import { useAudio } from '@/lib/stores/useAudio';
import { SettingsPopover } from '@/components/ui/SettingsPopover';
import { MuteButton } from '@/components/ui/MuteButton';
import { useCanPerform } from '@/lib/permissions';

/**
 * Header audio controls: a music status line, the single mute button and the
 * Settings popover. The host's custom boss music (YouTube) lives inside the
 * Settings popover (BossMusicSection); there is no separate Music Settings
 * button any more (walkthrough feedback 2026-12-15).
 */
export function MusicControls({ showStatus = true }: { showStatus?: boolean } = {}) {
  const isYoutubeAudioActive = useAudio(s => s.isYoutubeAudioActive);
  const isHost = useCanPerform('youtube');

  return (
    <div className="flex items-center gap-2">
      {/* The status line is about the host's custom boss music (YouTube). */}
      {!showStatus ? null : isHost ? (
        isYoutubeAudioActive && <span className="text-sm text-gray-300">🎵 Music playing</span>
      ) : (
        /* Non-host: read-only status indicator */
        <span className="text-sm text-gray-300">
          {isYoutubeAudioActive ? '🎵 Music playing' : 'Music stopped'}
        </span>
      )}

      <MuteButton />
      <SettingsPopover />
    </div>
  );
}
