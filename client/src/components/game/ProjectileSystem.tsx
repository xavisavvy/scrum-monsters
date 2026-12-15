import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Projectile } from './PlayerCharacter';
import { getQualityBudget } from '@/lib/settings/qualitySettings';
import {
  canAdmitOther,
  otherOverflow,
  registerProjectile,
  releaseProjectile,
  type ProjectileKind,
} from '@/lib/projectiles/projectileBudget';

/** Flight time of one projectile (1 / 0.03 frames at 60 FPS), independent of the frame cap. */
export const PROJECTILE_DURATION_MS = 550;

interface ProjectileSystemProps {
  projectiles: Projectile[];
  onProjectileComplete: (projectile: Projectile) => void;
  kind: ProjectileKind;
}

interface LiveProjectile {
  p: Projectile;
  startedAt: number;
  el: HTMLDivElement | null;
}

function bezierPoint(p: Projectile, t: number): { x: number; y: number } {
  const midX = p.startX + (p.targetX - p.startX) * 0.5;
  const midY = Math.min(p.startY, p.targetY) - 100; // arc 100px above
  const u = 1 - t;
  return {
    x: u * u * p.startX + 2 * u * t * midX + t * t * p.targetX,
    y: u * u * p.startY + 2 * u * t * midY + t * t * p.targetY,
  };
}

function place(entry: LiveProjectile, t: number): void {
  if (!entry.el) return;
  const { x, y } = bezierPoint(entry.p, t);
  const prev = bezierPoint(entry.p, Math.max(0, t - 0.05));
  const rotation = Math.atan2(y - prev.y, x - prev.x) * (180 / Math.PI);
  entry.el.style.transform = `translate3d(${x - 30}px, ${y - 30}px, 0) rotate(${rotation}deg)`;
}

/**
 * Projectile layer. Flight is time based and drawn by one rAF loop that writes
 * element transforms; React re-renders only when a projectile is added or removed.
 */
export function ProjectileSystem({ projectiles, onProjectileComplete, kind }: ProjectileSystemProps) {
  const [, setVersion] = useState(0);
  const liveRef = useRef<Map<string, LiveProjectile>>(new Map());
  // Ids that finished or were refused but may still sit in the prop until the parent removes them.
  const doneRef = useRef<Set<string>>(new Set());
  const rafRef = useRef<number | null>(null);
  const lastDrawRef = useRef(0);
  const completeRef = useRef(onProjectileComplete);
  const kindRef = useRef(kind);
  completeRef.current = onProjectileComplete;
  kindRef.current = kind;

  const drop = useCallback((id: string): LiveProjectile | undefined => {
    const entry = liveRef.current.get(id);
    if (!entry) return undefined;
    liveRef.current.delete(id);
    releaseProjectile(kindRef.current);
    return entry;
  }, []);

  const evictOverflow = useCallback((): Projectile[] => {
    if (kindRef.current !== 'other') return [];
    const evicted: Projectile[] = [];
    let n = otherOverflow(getQualityBudget().maxProjectiles);
    for (const id of Array.from(liveRef.current.keys())) {
      if (n <= 0) break;
      const entry = drop(id);
      if (entry) {
        doneRef.current.add(id);
        evicted.push(entry.p);
        n -= 1;
      }
    }
    return evicted;
  }, [drop]);

  const loop = useCallback(() => {
    rafRef.current = null;
    const live = liveRef.current;
    if (live.size === 0) return;

    const now = performance.now();
    const { maxHz } = getQualityBudget();
    if (now - lastDrawRef.current >= 1000 / maxHz - 1) {
      lastDrawRef.current = now;
      const finished: Projectile[] = [];
      for (const [id, entry] of live) {
        const t = Math.min(1, (now - entry.startedAt) / PROJECTILE_DURATION_MS);
        if (t >= 1) {
          finished.push(entry.p);
          drop(id);
          doneRef.current.add(id);
        } else {
          place(entry, t);
        }
      }
      const evicted = evictOverflow();
      const removed = finished.length + evicted.length;
      if (removed > 0) {
        setVersion(v => v + 1);
        // Report outside any setState updater.
        for (const p of finished) completeRef.current(p);
        for (const p of evicted) completeRef.current(p);
      }
    }
    if (live.size > 0) rafRef.current = requestAnimationFrame(loop);
  }, [drop, evictOverflow]);

  const ensureLoop = useCallback(() => {
    if (rafRef.current === null && liveRef.current.size > 0) {
      rafRef.current = requestAnimationFrame(loop);
    }
  }, [loop]);

  // Diff the prop by id: new ids start flying now, vanished ids are released.
  useEffect(() => {
    const live = liveRef.current;
    const ids = new Set(projectiles.map(p => p.id));
    let changed = false;
    const refused: Projectile[] = [];

    for (const id of Array.from(live.keys())) {
      if (!ids.has(id)) {
        drop(id);
        changed = true;
      }
    }
    for (const id of Array.from(doneRef.current)) {
      if (!ids.has(id)) doneRef.current.delete(id);
    }
    for (const p of projectiles) {
      if (live.has(p.id) || doneRef.current.has(p.id)) continue;
      if (kind === 'other' && !canAdmitOther(getQualityBudget().maxProjectiles)) {
        doneRef.current.add(p.id);
        refused.push(p);
        continue;
      }
      registerProjectile(kind);
      live.set(p.id, { p, startedAt: performance.now(), el: null });
      changed = true;
    }
    const evicted = evictOverflow();
    if (evicted.length > 0) changed = true;

    if (changed) setVersion(v => v + 1);
    ensureLoop();
    for (const p of refused) completeRef.current(p);
    for (const p of evicted) completeRef.current(p);
  }, [projectiles, kind, drop, evictOverflow, ensureLoop]);

  // Unmount: stop the loop and release everything still registered.
  useEffect(() => {
    const live = liveRef.current;
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      for (const id of Array.from(live.keys())) drop(id);
    };
  }, [drop]);

  const { dropShadow } = getQualityBudget();

  return (
    <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 100 }}>
      {Array.from(liveRef.current.entries()).map(([id, entry]) => (
        <div
          key={id}
          ref={el => {
            entry.el = el;
            if (el) {
              place(entry, Math.min(1, (performance.now() - entry.startedAt) / PROJECTILE_DURATION_MS));
            }
          }}
          className="absolute text-6xl"
          style={{
            left: 0,
            top: 0,
            willChange: 'transform',
            transition: 'none',
            zIndex: 25,
            ...(dropShadow
              ? {
                  textShadow: '3px 3px 6px rgba(0,0,0,0.9)',
                  filter: 'drop-shadow(0 0 8px rgba(255,0,0,0.5))',
                }
              : {}),
          }}
        >
          {entry.p.emoji}
        </div>
      ))}
    </div>
  );
}
