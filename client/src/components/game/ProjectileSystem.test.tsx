import React, { Profiler } from 'react';
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Projectile } from './PlayerCharacter';

const budget = { maxHz: 60 as 30 | 60, maxProjectiles: 60, particleScale: 1, dropShadow: true, maxDamageNumbers: 8, maxThrowsInFlight: 12, maxSplats: 24, maxSplatsPerAvatar: 3 };

vi.mock('@/lib/settings/qualitySettings', () => ({
  getQualityBudget: () => budget,
}));

import { PROJECTILE_DURATION_MS, ProjectileSystem } from './ProjectileSystem';
import {
  liveProjectileCount,
  registerProjectile,
  resetProjectileBudgetForTests,
} from '@/lib/projectiles/projectileBudget';

let rafQueue: Array<{ id: number; cb: FrameRequestCallback }> = [];
let rafId = 0;

function proj(id: string): Projectile {
  return { id, startX: 0, startY: 200, targetX: 400, targetY: 200, progress: 0, emoji: 'X' };
}

/** Advance the fake clock in 8 ms steps, running whichever rAF callbacks are queued each step. */
function advance(ms: number) {
  const steps = Math.ceil(ms / 8);
  for (let i = 0; i < steps; i++) {
    act(() => {
      vi.advanceTimersByTime(8);
      const q = rafQueue;
      rafQueue = [];
      q.forEach(f => f.cb(performance.now()));
    });
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  rafQueue = [];
  rafId = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    rafId += 1;
    rafQueue.push({ id: rafId, cb });
    return rafId;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    rafQueue = rafQueue.filter(f => f.id !== id);
  });
  budget.maxHz = 60;
  budget.maxProjectiles = 60;
  budget.dropShadow = true;
  resetProjectileBudgetForTests();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ProjectileSystem', () => {
  it.each([60, 30] as const)('completes one projectile once after about 550 ms at %i Hz', hz => {
    budget.maxHz = hz;
    const done = vi.fn();
    render(<ProjectileSystem kind="own" projectiles={[proj('a')]} onProjectileComplete={done} />);
    advance(PROJECTILE_DURATION_MS - 40);
    expect(done).not.toHaveBeenCalled();
    advance(120);
    expect(done).toHaveBeenCalledTimes(1);
    advance(200);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('does not restart a flying projectile when another is added', () => {
    const done = vi.fn();
    const { rerender } = render(
      <ProjectileSystem kind="own" projectiles={[proj('a')]} onProjectileComplete={done} />,
    );
    advance(300);
    rerender(
      <ProjectileSystem kind="own" projectiles={[proj('a'), proj('b')]} onProjectileComplete={done} />,
    );
    advance(300); // t = 600: a done, b at 300
    expect(done).toHaveBeenCalledTimes(1);
    expect(done.mock.calls[0][0].id).toBe('a');
    advance(300); // t = 900: b done
    expect(done).toHaveBeenCalledTimes(2);
    expect(done.mock.calls[1][0].id).toBe('b');
  });

  it('re-renders React only when a projectile is added or removed', () => {
    let renders = 0;
    const done = vi.fn();
    const ui = (list: Projectile[]) => (
      <Profiler id="p" onRender={() => (renders += 1)}>
        <ProjectileSystem kind="own" projectiles={list} onProjectileComplete={done} />
      </Profiler>
    );
    const { rerender } = render(ui([]));
    rerender(ui([proj('a')]));
    advance(100); // let the add render settle
    renders = 0;
    advance(PROJECTILE_DURATION_MS + 100);
    expect(done).toHaveBeenCalledTimes(1);
    expect(renders).toBeLessThanOrEqual(1);
  });

  it('mounts at most maxProjectiles other-player nodes and reports the rest', () => {
    budget.maxProjectiles = 10;
    const done = vi.fn();
    const list = Array.from({ length: 12 }, (_, i) => proj(`o${i}`));
    const { container } = render(
      <ProjectileSystem kind="other" projectiles={list} onProjectileComplete={done} />,
    );
    expect(container.querySelectorAll('.text-6xl').length).toBe(10);
    expect(done).toHaveBeenCalledTimes(2);
  });

  it('evicts other-player projectiles when own shots push the total over the cap', () => {
    budget.maxProjectiles = 3;
    const done = vi.fn();
    const list = [proj('o1'), proj('o2'), proj('o3')];
    const { container } = render(
      <ProjectileSystem kind="other" projectiles={list} onProjectileComplete={done} />,
    );
    registerProjectile('own');
    registerProjectile('own');
    advance(40);
    expect(container.querySelectorAll('.text-6xl').length).toBe(1);
    expect(done).toHaveBeenCalledTimes(2);
  });

  it('uses no shadows unless the budget allows them', () => {
    budget.dropShadow = false;
    const { container, unmount } = render(
      <ProjectileSystem kind="own" projectiles={[proj('a')]} onProjectileComplete={vi.fn()} />,
    );
    const node = container.querySelector('.text-6xl') as HTMLElement;
    expect(node.getAttribute('style') ?? '').not.toContain('drop-shadow');
    expect(node.style.textShadow).toBe('');
    unmount();

    budget.dropShadow = true;
    const high = render(
      <ProjectileSystem kind="own" projectiles={[proj('a')]} onProjectileComplete={vi.fn()} />,
    );
    const hn = high.container.querySelector('.text-6xl') as HTMLElement;
    expect(hn.style.filter).toContain('drop-shadow');
    expect(hn.style.textShadow).not.toBe('');
  });

  it('cancels the loop and releases the budget on unmount', () => {
    const { unmount } = render(
      <ProjectileSystem kind="own" projectiles={[proj('a'), proj('b')]} onProjectileComplete={vi.fn()} />,
    );
    expect(liveProjectileCount()).toBe(2);
    unmount();
    expect(liveProjectileCount()).toBe(0);
    expect(rafQueue.length).toBe(0);
  });
});
