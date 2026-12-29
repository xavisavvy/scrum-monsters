import { toast } from 'sonner';
import type { NudgeReason } from '@shared/nudge';
import { useAudio } from './stores/useAudio';

const ASK: Record<NudgeReason, { toast: string; title: string }> = {
  ready: { toast: 'Ready up when you are.', title: 'Are you ready?' },
  vote: { toast: 'The team is waiting for your vote.', title: 'Your vote is needed' },
};

let titleBefore: string | null = null;

function restoreTitle() {
  if (document.hidden || titleBefore === null) return;
  document.title = titleBefore;
  titleBefore = null;
  document.removeEventListener('visibilitychange', restoreTitle);
}

/**
 * Someone who runs the round is waiting for you. Shown, felt on phones that can
 * vibrate, heard unless muted, and put in the tab's title when the game is in the
 * background, where the other three go unnoticed.
 */
export function showNudge({ reason, byName }: { reason: NudgeReason; byName: string }) {
  const ask = ASK[reason];
  toast(`${byName} nudged you`, { id: 'nudge', description: ask.toast, duration: 8000 });
  useAudio.getState().playHit();
  navigator.vibrate?.([120, 60, 120]);
  if (document.hidden) {
    if (titleBefore === null) {
      titleBefore = document.title;
      document.addEventListener('visibilitychange', restoreTitle);
    }
    document.title = `(!) ${ask.title}`;
  }
}
