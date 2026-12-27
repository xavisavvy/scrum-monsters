import { useAudio } from '@/lib/stores/useAudio';
import { useCanPerform } from '@/lib/permissions';

/**
 * The status line about the host's custom boss music (YouTube). Whoever can
 * play it is only told while it plays; everyone else also reads that it does not.
 */
export function useMusicStatus(): 'Music playing' | 'Music stopped' | null {
  const isYoutubeAudioActive = useAudio((s) => s.isYoutubeAudioActive);
  const isHost = useCanPerform('youtube');

  if (isYoutubeAudioActive) return 'Music playing';
  return isHost ? null : 'Music stopped';
}
