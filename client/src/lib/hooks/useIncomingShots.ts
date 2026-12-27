import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Projectile } from '@/components/game/PlayerCharacter';
import type { useWebSocket } from '@/lib/stores/useWebSocket';
import { canAdmitOther } from '@/lib/projectiles/projectileBudget';
import { getQualityBudget } from '@/lib/settings/qualitySettings';
import type { RingAttack, RingAttackProjectile } from '@shared/gameEvents';

type Point = { x: number; y: number };

/** Hits within this many pixels of your centre hurt: a much larger area than your own shots need. */
const BOSS_HIT_RADIUS = 300;

interface IncomingShotsOptions {
  socket: ReturnType<typeof useWebSocket.getState>['socket'];
  playerId: string | undefined;
  emit: (event: 'boss_damage_player', data?: unknown) => void;
  playHit: () => void;
  addAttackAnimation: (animation: {
    id: string;
    playerId: string;
    damage: number;
    timestamp: number;
    x: number;
    y: number;
  }) => void;
  /** Your centre in viewport pixels from the top left, for the hit check. */
  ownCenter: () => Point;
  /**
   * Maps a relayed point, in world percentages, to this screen. `ring` says which
   * end of a boss ring shot it is; other players' shots pass nothing.
   */
  fromWorldPercent: (x: number, y: number, ring?: 'start' | 'target') => Point;
  /** Where a hero is drawn on this screen, or null when this screen doesn't know. */
  heroCenter: (playerId: string) => Point | null;
  /**
   * Phones: a boss ring hurts you once at most. Their heroes stand in one short line
   * and cannot dodge, so every shot of everyone's ring would land on each of them.
   */
  oneHitPerRing?: boolean;
}

/** Shots that come at you or past you: boss ring attacks and other players' shots. */
export function useIncomingShots(options: IncomingShotsOptions) {
  const [bossProjectiles, setBossProjectiles] = useState<Projectile[]>([]);
  const [otherProjectiles, setOtherProjectiles] = useState<Projectile[]>([]);
  // Read by the listeners and callbacks, so they never re-register for a new callback.
  const latest = useRef(options);
  useLayoutEffect(() => { latest.current = options; });
  const hitByRing = useRef(false);

  const { socket, playerId } = options;

  useEffect(() => {
    if (!socket) return;

    // Create handler functions that can be properly removed.
    const handleBossRingAttack = ({ projectiles: ringProjectiles }: RingAttack) => {
      const { fromWorldPercent } = latest.current;
      hitByRing.current = false;
      setBossProjectiles(ringProjectiles.map((proj: RingAttackProjectile) => {
        const target = fromWorldPercent(proj.targetX, proj.targetY, 'target');
        // Use projectile's startX/startY as boss position (server sends boss center as 50%, 40%)
        const boss = fromWorldPercent(proj.startX, proj.startY, 'start');

        return {
          id: proj.id,
          startX: boss.x,
          startY: boss.y,
          targetX: target.x,
          targetY: target.y,
          progress: 0,
          emoji: proj.emoji
        };
      }));
    };

    // player_projectile_fired remains `any` until 45-05 types the full socket
    // boundary — its schema needs cross-checking against server emit sites
    // (Phase 45 H5 cluster).
    /* eslint-disable @typescript-eslint/no-explicit-any */
    const handlePlayerProjectileFired = ({ playerId: shooterId, startX, startY, targetX, targetY, emoji, targetPlayerId, projectileId }: any) => {
      if (shooterId === playerId) return; // Skip own projectiles

      // Other players' shots are cosmetic: over budget they are dropped before any state update.
      if (!canAdmitOther(getQualityBudget().maxProjectiles)) return;

      // Avatars are drawn in screen space, but the relayed coordinates went through the
      // shooter's world mapping, which only agrees with ours on windows of the same shape.
      // So start the shot at the shooter's avatar as drawn here, and aim a player-targeted
      // shot at that avatar as drawn here. The relayed points are the fallback, and the
      // boss target, which lives in world space.
      const { heroCenter, fromWorldPercent } = latest.current;
      const start = heroCenter(shooterId) ?? fromWorldPercent(startX, startY);
      const target = (targetPlayerId ? heroCenter(targetPlayerId) : null) ?? fromWorldPercent(targetX, targetY);

      const newProjectile = {
        id: projectileId,
        startX: start.x,
        startY: start.y,
        targetX: target.x,
        targetY: target.y,
        emoji,
        targetPlayerId,
        progress: 0
      };

      setOtherProjectiles(prev => [...prev, newProjectile]);
    };
    /* eslint-enable @typescript-eslint/no-explicit-any */

    // Add listeners with specific handler references
    socket.on('boss_ring_attack', handleBossRingAttack);
    socket.on('player_projectile_fired', handlePlayerProjectileFired);

    return () => {
      socket.off('boss_ring_attack', handleBossRingAttack);
      socket.off('player_projectile_fired', handlePlayerProjectileFired);
    };
  }, [socket, playerId]);

  const handleOtherComplete = useCallback((projectile: Projectile) => {
    setOtherProjectiles(prev => prev.filter(p => p.id !== projectile.id));
  }, []);

  // Boss projectile collision handler
  const handleBossComplete = useCallback((projectile: Projectile) => {
    // Remove the boss projectile
    setBossProjectiles(prev => prev.filter(p => p.id !== projectile.id));

    const { playerId, ownCenter, playHit, addAttackAnimation, emit, oneHitPerRing } = latest.current;
    if (!playerId || (oneHitPerRing && hitByRing.current)) return;

    // Both points are in viewport pixels from the top left.
    const me = ownCenter();
    if (Math.hypot(me.x - projectile.targetX, me.y - projectile.targetY) >= BOSS_HIT_RADIUS) return;
    hitByRing.current = true;

    const damage = Math.floor(Math.random() * 3) + 2; // 2-4 damage

    // Play hit sound
    playHit();

    // Add attack animation
    addAttackAnimation({
      id: projectile.id,
      playerId: 'boss',
      damage,
      timestamp: Date.now(),
      x: projectile.targetX,
      y: projectile.targetY
    });

    // Emit boss damage to server, only ever for yourself
    emit('boss_damage_player', { playerId, damage });
  }, []);

  return { bossProjectiles, otherProjectiles, handleBossComplete, handleOtherComplete };
}
