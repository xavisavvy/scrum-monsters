import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { Projectile } from '@/components/game/PlayerCharacter';
import type { AvatarClass, TeamType } from '@/lib/gameTypes';
import { getProjectileEmoji } from '@/lib/projectiles/projectileEmoji';

type Point = { x: number; y: number };

interface ShotsOptions {
  player: { id: string; team: TeamType; avatar: AvatarClass } | null;
  gamePhase: string | undefined;
  emit: (event: 'player_projectile' | 'attack_boss' | 'attack_player', data?: unknown) => void;
  playHit: () => void;
  addAttackAnimation: (animation: {
    id: string;
    playerId: string;
    damage: number;
    timestamp: number;
    x: number;
    y: number;
  }) => void;
  /** Whether a shot landing at (x, y), in viewport pixels, hits the boss on this screen. */
  isBossHit: (x: number, y: number) => boolean;
  /** Maps a point on this screen to the percentages other players receive. */
  toRelay: (x: number, y: number) => Point;
}

export interface Shot {
  start: Point;
  target: Point;
  targetPlayerId?: string | null;
}

/** The current player's own shots: flight, landing and boss damage. */
export function useShots(options: ShotsOptions) {
  const [projectiles, setProjectiles] = useState<Projectile[]>([]);
  // shoot() keeps one identity and reads the latest options from here.
  const latest = useRef(options);
  useLayoutEffect(() => { latest.current = options; });

  const shoot = useCallback((shot: Shot) => {
    const { player, emit, toRelay } = latest.current;
    const { start, target } = shot;
    const emoji = player ? getProjectileEmoji(player.avatar) : '⚡';

    setProjectiles(prev => [...prev, {
      id: Math.random().toString(36).substring(2, 15),
      startX: start.x,
      startY: start.y,
      targetX: target.x,
      targetY: target.y,
      emoji,
      progress: 0,
    }]);

    // Receivers draw the shot from this player's avatar on their own screen; the start
    // coordinates are a fallback for when they don't know where this player is yet.
    const relayStart = toRelay(start.x, start.y);
    const relayTarget = toRelay(target.x, target.y);
    emit('player_projectile', {
      startX: relayStart.x,
      startY: relayStart.y,
      targetX: relayTarget.x,
      targetY: relayTarget.y,
      emoji,
      ...('targetPlayerId' in shot ? { targetPlayerId: shot.targetPlayerId || undefined } : {}),
    });
  }, []);

  const { player, gamePhase, emit, playHit, addAttackAnimation, isBossHit } = options;

  const handleComplete = useCallback((projectile: Projectile) => {
    // Remove the projectile from the list
    setProjectiles(prev => prev.filter(p => p.id !== projectile.id));

    if (!player) return;

    if (player.team === 'spectators' && projectile.targetPlayerId) {
      // Spectator attacking player
      const damage = Math.floor(Math.random() * 3) + 1; // 1-3 damage

      // Play hit sound
      playHit();

      // Add attack animation
      addAttackAnimation({
        id: projectile.id,
        playerId: player.id,
        damage,
        timestamp: Date.now(),
        x: projectile.targetX,
        y: projectile.targetY,
      });

      // Emit player attack to server
      emit('attack_player', { targetId: projectile.targetPlayerId, damage });
    } else if (isBossHit(projectile.targetX, projectile.targetY) && gamePhase === 'battle') {
      // The server decides the damage (gameState.attackBoss ignores this value);
      // the number shown over the boss comes from combat:boss_damaged.
      const damage = Math.floor(Math.random() * 3) + 1;

      // Play hit sound
      playHit();

      // Emit attack to server
      emit('attack_boss', { damage });
    }
  }, [player, gamePhase, emit, playHit, addAttackAnimation, isBossHit]);

  return { projectiles, shoot, handleComplete };
}
