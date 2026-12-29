import { toast } from 'sonner';
import { TUTORIAL_STEPS, useTutorial } from '@/lib/stores/useTutorial';
import { useGameState } from '@/lib/stores/useGameState';

// Battle sub-phases that share the same walkthrough:battle tutorial.
// Replay during any of these maps to walkthrough:battle, not walkthrough:<sub-phase>.
const BATTLE_SUB_PHASES = new Set([
  'battle',
  'scoring',
  'reveal',
  'discussion',
  'victory',
  'next_level',
]);

function resolveTutorialPhase(currentPhase: string): string {
  return BATTLE_SUB_PHASES.has(currentPhase) ? 'battle' : currentPhase;
}

/** The two help actions, shared by the desktop help menu and the phone menu. */
export function useTutorialReplay() {
  const startTutorial = useTutorial((s) => s.startTutorial);
  const resetTutorial = useTutorial((s) => s.resetTutorial);
  const resetAllTutorials = useTutorial((s) => s.resetAllTutorials);
  const currentPhase = useGameState((s) => s.currentLobby?.gamePhase);

  const replay = () => {
    const id = currentPhase ? `walkthrough:${resolveTutorialPhase(currentPhase)}` : null;
    if (!id || !TUTORIAL_STEPS[id]) {
      toast('No tutorial available for this phase', { id: 'tutorial-restart' });
      return;
    }
    resetTutorial(id);
    startTutorial(id);
    toast('Tutorial started!', { id: 'tutorial-restart' });
  };

  const resetAll = () => {
    resetAllTutorials();
    toast('All tutorials reset', { id: 'tutorial-reset' });
  };

  return { replay, resetAll };
}
