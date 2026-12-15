import { RetroButton } from '@/components/ui/retro-button';
import { useAudio } from '@/lib/stores/useAudio';

// The one mute for all sound (revised D-13): lobby music, boss music,
// YouTube and sound effects together. Used in the lobby and battle HUDs.
export function MuteButton() {
  const muted = useAudio((s) => s.effectiveVolume() === 0);
  const toggleMute = useAudio((s) => s.toggleMute);

  return (
    <RetroButton
      onClick={toggleMute}
      size="sm"
      variant="secondary"
      aria-label={muted ? 'Unmute sound' : 'Mute all sound'}
      aria-pressed={muted}
    >
      {muted ? '🔇' : '🔊'}
    </RetroButton>
  );
}
