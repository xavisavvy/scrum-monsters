import { SettingsPopover } from '@/components/ui/SettingsPopover';
import { MuteButton } from '@/components/ui/MuteButton';
import { useMusicStatus } from '@/lib/hooks/useMusicStatus';

/**
 * Header audio controls: a music status line, the single mute button and the
 * Settings popover. The host's custom boss music (YouTube) lives inside the
 * Settings popover (BossMusicSection); there is no separate Music Settings
 * button any more (walkthrough feedback 2026-12-15).
 */
export function MusicControls({ showStatus = true }: { showStatus?: boolean } = {}) {
  const status = useMusicStatus();

  return (
    <div className="flex items-center gap-2">
      {showStatus && status && (
        <span className="text-sm text-gray-300">
          {status === 'Music playing' ? `🎵 ${status}` : status}
        </span>
      )}

      <MuteButton />
      <SettingsPopover />
    </div>
  );
}
