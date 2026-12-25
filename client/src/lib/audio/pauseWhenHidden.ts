import { useAudio } from '@/lib/stores/useAudio';

/**
 * On phones and tablets, hold all sound while the page is hidden. Opening an
 * invite in Messenger and then in the browser or the installed app leaves the
 * first page alive, and both would play. Desktop keeps playing: a host may work
 * in another tab with the music on.
 */
export function pauseAudioWhenHidden(): () => void {
  if (!window.matchMedia?.('(pointer: coarse)').matches) return () => {};

  const update = () => useAudio.getState().setPageHidden(document.visibilityState === 'hidden');
  const hide = () => useAudio.getState().setPageHidden(true);

  document.addEventListener('visibilitychange', update);
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', update);
  update();
  return () => {
    document.removeEventListener('visibilitychange', update);
    window.removeEventListener('pagehide', hide);
    window.removeEventListener('pageshow', update);
    useAudio.getState().setPageHidden(false);
  };
}
