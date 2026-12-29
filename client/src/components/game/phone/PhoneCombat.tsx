import { useCallback, useEffect, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useBattleEmotes } from '@/lib/hooks/useBattleEmotes';
import { useIncomingShots } from '@/lib/hooks/useIncomingShots';
import { useShots } from '@/lib/hooks/useShots';
import { useAudio } from '@/lib/stores/useAudio';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { heroSpot } from '@/lib/utils/heroSpot';
import { ProjectileSystem } from '../ProjectileSystem';
import { EmoteBubbles } from './EmoteBubbles';
import { usePhoneArena, type Point } from './phoneArena';
import './phone-combat.css';

/* Where the boss can be hit on a desktop screen, in percent of the window
   (PlayerController's isBossHit). A point keeps its share of the box between the
   two layouts. */
const BOSS_LEFT = 30;
const BOSS_WIDTH = 40;
const BOSS_TOP = 20;
const BOSS_HEIGHT = 60;

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const keyOf = (point: Point) => `${point.x},${point.y}`;

/** Your place in the line, as desktop screens know it (percent, y from the bottom). */
function ownSpot(): Point {
  const { currentLobby, currentPlayer } = useGameState.getState();
  const index = currentLobby?.players.findIndex(p => p.id === currentPlayer?.id) ?? -1;
  return heroSpot(index);
}

/**
 * Shots and emote bubbles of the phone battle. It sits in the battle root, not in
 * the grid, and takes no taps: PhoneBossArea hands it the tapped point. A tap is
 * one shot, and the shot's landing is the one attack_boss (D-07).
 */
export function PhoneCombat() {
  const arena = usePhoneArena();
  const player = useGameState(s => s.currentPlayer);
  const gamePhase = useGameState(s => s.currentLobby?.gamePhase);
  const addAttackAnimation = useGameState(s => s.addAttackAnimation);
  const { emit, socket } = useWebSocket(useShallow(s => ({ emit: s.emit, socket: s.socket })));
  const playHit = useAudio(s => s.playHit);

  /** The sprite box as it was when each shot was fired, by target. */
  const firedAt = useRef(new Map<string, DOMRect>());
  /** The start of the shot being fired: relayed as your place in the line. */
  const startRef = useRef<Point | null>(null);

  const isBossHit = useCallback((x: number, y: number) => {
    const key = keyOf({ x, y });
    const fired = firedAt.current.get(key);
    firedAt.current.delete(key);
    const box = arena.getSpriteRect();
    if (!box) return false;
    let px = x;
    let py = y;
    // The phone was turned during the flight: judge the shot by its share of the box.
    if (fired?.width && fired.height
      && (fired.left !== box.left || fired.top !== box.top
        || fired.width !== box.width || fired.height !== box.height)) {
      px = box.left + ((x - fired.left) / fired.width) * box.width;
      py = box.top + ((y - fired.top) / fired.height) * box.height;
    }
    return px >= box.left && px <= box.right && py >= box.top && py <= box.bottom;
  }, [arena]);

  // Called with the shot's start, then its target.
  const toRelay = useCallback((x: number, y: number) => {
    const start = startRef.current;
    if (start && start.x === x && start.y === y) {
      const spot = ownSpot();
      // Shots are relayed with y from the top, positions with y from the bottom.
      return { x: spot.x, y: 100 - spot.y };
    }
    const box = arena.getSpriteRect();
    const shareX = box?.width ? clamp01((x - box.left) / box.width) : 0.5;
    const shareY = box?.height ? clamp01((y - box.top) / box.height) : 0.5;
    return { x: BOSS_LEFT + shareX * BOSS_WIDTH, y: BOSS_TOP + shareY * BOSS_HEIGHT };
  }, [arena]);

  const { projectiles, shoot, handleComplete } = useShots({
    player,
    gamePhase,
    emit,
    playHit,
    addAttackAnimation,
    isBossHit,
    toRelay,
  });

  // A downed player may shoot, as on desktop; the server turns the attack down.
  useEffect(() => {
    arena.onSpriteTap.current = (target: Point) => {
      if (useGameState.getState().currentLobby?.gamePhase !== 'battle') return;
      const box = arena.getSpriteRect();
      if (box) firedAt.current.set(keyOf(target), box);
      const start = arena.getOwnCenter();
      startRef.current = start;
      shoot({ start, target });
    };
    return () => {
      arena.onSpriteTap.current = () => {};
    };
  }, [arena, shoot]);

  const { bossProjectiles, otherProjectiles, handleBossComplete, handleOtherComplete } =
    useIncomingShots({
      socket,
      playerId: player?.id,
      emit,
      playHit,
      addAttackAnimation,
      ownCenter: () => (player?.team === 'spectators' ? null : arena.getOwnCenter()),
      fromWorldPercent: (x, y, ring) => {
        const box = arena.getSpriteRect();
        // The ring comes out of the boss and lands around where you stand in the line.
        if (ring === 'start' && box) {
          return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
        }
        if (ring === 'target') {
          const me = arena.getOwnCenter();
          const spot = ownSpot();
          return {
            x: me.x + ((x - spot.x) / 100) * window.innerWidth,
            y: me.y - ((y - spot.y) / 100) * window.innerHeight,
          };
        }
        if (!box) return arena.getOwnCenter();
        return {
          x: box.left + clamp01((x - BOSS_LEFT) / BOSS_WIDTH) * box.width,
          y: box.top + clamp01((y - BOSS_TOP) / BOSS_HEIGHT) * box.height,
        };
      },
      heroCenter: playerId => {
        const shown = arena.getHeroCenter(playerId) ?? arena.getOverflowCenter();
        if (shown) return shown;
        const box = arena.getSpriteRect();
        return box ? { x: box.left + box.width / 2, y: box.bottom } : null;
      },
    });

  const { emotes, sendEmote } = useBattleEmotes({ getOwnPosition: arena.getOwnCenter });
  useEffect(() => {
    arena.sendEmote.current = sendEmote;
  });

  return (
    <div className="pb-combat" data-testid="phone-combat" data-over-boss="">
      <ProjectileSystem kind="own" projectiles={projectiles} onProjectileComplete={handleComplete} />
      <ProjectileSystem kind="boss" projectiles={bossProjectiles} onProjectileComplete={handleBossComplete} />
      <ProjectileSystem kind="other" projectiles={otherProjectiles} onProjectileComplete={handleOtherComplete} />
      <EmoteBubbles emotes={emotes} />
    </div>
  );
}
