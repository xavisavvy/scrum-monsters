import { useState, useEffect } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useReducedMotion } from 'framer-motion';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { useOrientation } from '@/hooks/useOrientation';
import { useBossIntro } from '@/lib/stores/useBossIntro';
import { useGameState } from '@/lib/stores/useGameState';
import { useQuality } from '@/lib/settings/qualitySettings';

const BATTLE_PHASES = new Set(['battle', 'scoring', 'reveal', 'discussion']);

/**
 * Soft "rotate device" overlay for portrait mobile during battle phases.
 * Dismissed state resets on phase change so the nudge reappears per phase.
 * Never blocks interaction — users can always dismiss and continue.
 */
export function RotateDeviceOverlay() {
  const isMobile = useIsMobile();
  const isPortrait = useOrientation();
  const prefersReduced = useReducedMotion();
  const animations = useQuality((s) => s.animations);
  const reduced = !!prefersReduced || animations === 'reduced';
  const { currentLobby } = useGameState();
  const [dismissed, setDismissed] = useState(false);
  // Both would open on the same phone at once; the boss intro card goes first.
  const introOpen = useBossIntro((s) => s.openBossId !== null);

  const gamePhase = currentLobby?.gamePhase;

  // Reset dismissed state whenever the game phase changes
  useEffect(() => {
    setDismissed(false);
  }, [gamePhase]);

  const shouldShow =
    isMobile &&
    isPortrait &&
    gamePhase !== undefined &&
    BATTLE_PHASES.has(gamePhase) &&
    !dismissed &&
    !introOpen;

  if (!shouldShow) return null;

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && setDismissed(true)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          aria-label="Rotate device prompt"
          className="fixed inset-0 z-[999] flex flex-col items-center justify-center overflow-y-auto bg-black/85 p-6 text-white outline-none"
        >
      {/* Rotate icon */}
      <div
        className="text-7xl mb-6 select-none"
        style={reduced ? undefined : { animation: 'spin 2s linear infinite' }}
        aria-hidden="true"
      >
        &#10227;
      </div>

      <DialogPrimitive.Title className="mb-3 text-center font-jrpg text-lg leading-snug text-yellow-400">
        Rotate Your Device
      </DialogPrimitive.Title>

      <DialogPrimitive.Description className="mb-8 max-w-sm text-center text-xs leading-relaxed text-gray-300">
        Turn your phone to landscape for the best battle experience
      </DialogPrimitive.Description>

      <button
        onClick={() => setDismissed(true)}
        className="retro-button px-6 py-3 text-sm font-jrpg border-2 border-retro-accent
                   bg-black text-retro-accent hover:bg-retro-accent hover:text-black
                   transition-colors duration-200 rounded"
      >
        Continue Anyway
      </button>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
