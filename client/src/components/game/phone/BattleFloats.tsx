import { memo, useLayoutEffect, useRef } from 'react';
import { usePhoneToastArea } from '@/lib/hooks/usePhoneToastArea';
import { useGameState } from '@/lib/stores/useGameState';
import { useProgression } from '@/lib/stores/useProgression';
import { FloatingXPManager } from '../FloatingXPManager';
import { LevelUpCelebration } from '../LevelUpCelebration';
import { TeamCelebration } from '../TeamCelebration';
import { TeamPerformanceTracker } from '../TeamPerformanceTracker';
import { usePhoneArena } from './phoneArena';
import './phone-bar.css';

const MemoTracker = memo(TeamPerformanceTracker);
const MemoCelebration = memo(TeamCelebration);

/**
 * Celebrations and trackers, mounted in the phases DesktopBattle mounts them in.
 * It sits in the battle root, not in the grid, so it lays a box over the boss
 * sprite: the team celebration, the experience numbers and toasts stay there.
 * The level-up celebration stays full screen.
 */
export function BattleFloats() {
  const arena = usePhoneArena();
  const gamePhase = useGameState(s => s.currentLobby?.gamePhase);
  const hasBoss = useGameState(s => !!s.currentLobby?.boss);
  const avatar = useGameState(s => s.currentPlayer?.avatar);
  const levelledUp = useProgression(s => !!s.levelUp?.active);
  const areaRef = useRef<HTMLDivElement>(null);

  // Styles are set on the element, so they are in place before anyone measures
  // it: usePhoneToastArea's resize listener is added after this one.
  useLayoutEffect(() => {
    const area = areaRef.current;
    const box = arena.spriteBoxRef.current;
    if (!area || !box) return;
    const place = () => {
      const rect = box.getBoundingClientRect();
      const origin = area.parentElement!.getBoundingClientRect();
      Object.assign(area.style, {
        top: `${rect.top - origin.top}px`,
        left: `${rect.left - origin.left}px`,
        right: 'auto',
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      });
    };
    place();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    observer?.observe(box);
    window.addEventListener('resize', place);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', place);
    };
    // The box is a button in battle and a div otherwise: find it again.
  }, [arena, gamePhase, hasBoss]);
  usePhoneToastArea(areaRef);

  const inBattle = gamePhase === 'battle';
  const inRound = inBattle || gamePhase === 'discussion';

  return (
    <>
      <div ref={areaRef} className="pb-floats" data-testid="phone-floats" data-over-boss="">
        {inRound && <MemoCelebration contained />}
        {inBattle && <FloatingXPManager contained />}
      </div>
      {inRound && <MemoTracker />}
      {inBattle && levelledUp && avatar && <LevelUpCelebration playerClass={avatar} />}
    </>
  );
}
