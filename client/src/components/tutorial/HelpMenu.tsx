import { HelpCircle } from 'lucide-react';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { TUTORIAL_STEPS, useTutorial } from '@/lib/stores/useTutorial';
import { useGameState } from '@/lib/stores/useGameState';
import { toast } from 'sonner';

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

export function HelpMenu() {
  const startTutorial = useTutorial((s) => s.startTutorial);
  const resetTutorial = useTutorial((s) => s.resetTutorial);
  const resetAllTutorials = useTutorial((s) => s.resetAllTutorials);
  const currentPhase = useGameState((s) => s.currentLobby?.gamePhase);

  const handleReplay = () => {
    if (!currentPhase) {
      toast('No tutorial available for this phase', { id: 'tutorial-restart' });
      return;
    }
    const id = `walkthrough:${resolveTutorialPhase(currentPhase)}`;
    if (!TUTORIAL_STEPS[id]) {
      toast('No tutorial available for this phase', { id: 'tutorial-restart' });
      return;
    }
    resetTutorial(id);
    startTutorial(id);
    toast('Tutorial started!', { id: 'tutorial-restart' });
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          data-hint-target="help-menu"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-gray-900/80 border border-gray-600 hover:border-amber-500/50 transition-colors"
          aria-label="Help menu"
        >
          <HelpCircle className="w-5 h-5 text-gray-400" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="w-72 bg-gray-900/95 border-amber-500/40 z-[200]"
        side="top"
        sideOffset={8}
        collisionPadding={16}
      >
        <div className="flex flex-col gap-1">
          <h3 className="font-bold text-amber-400 text-sm">Help</h3>
          <button
            onClick={handleReplay}
            className="block min-h-[44px] w-full rounded px-2 text-left text-xs text-gray-200 hover:bg-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ffd700]"
          >
            Replay Tutorial
          </button>
          <button
            onClick={() => {
              resetAllTutorials();
              toast('All tutorials reset', { id: 'tutorial-reset' });
            }}
            className="block min-h-[44px] w-full rounded px-2 text-left text-xs text-gray-400 hover:bg-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ffd700]"
          >
            Reset All Hints
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
