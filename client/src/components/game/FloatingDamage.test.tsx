import { render, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { FloatingDamage, type FloatingDamageType } from './FloatingDamage';
import { useGameState, BOSS_EFFECT_KEY } from '@/lib/stores/useGameState';

function renderVariant(type: FloatingDamageType, amount: number, onComplete = () => {}) {
  const { container } = render(
    <FloatingDamage amount={amount} startPosition={{ x: 0, y: 0 }} onComplete={onComplete} type={type} />
  );
  return container.querySelector('.floating-damage') as HTMLElement;
}

describe('FloatingDamage variants', () => {
  it('damage renders -N', () => {
    expect(renderVariant('damage', 12).textContent).toBe('-12');
  });

  it('heal renders +N', () => {
    expect(renderVariant('heal', 12).textContent).toBe('+12');
  });

  it('blocked renders BLOCKED N at 1rem', () => {
    const el = renderVariant('blocked', 12);
    expect(el.textContent).toBe('BLOCKED 12');
    expect(el.style.fontSize).toBe('1rem');
  });

  it('crit renders CRIT! N in gold with a larger font', () => {
    const el = renderVariant('crit', 40);
    expect(el.textContent).toBe('CRIT! 40');
    expect(el.style.fontSize).toBe('1.8rem');
    expect(el.style.color).toMatch(/#F5B041|rgb\(245, 176, 65\)/i);
  });

  it('dodge renders DODGE with no digits', () => {
    for (const amount of [0, 30]) {
      const el = renderVariant('dodge', amount);
      expect(el.textContent).toBe('DODGE');
      expect(el.textContent).not.toMatch(/\d/);
      expect(el.style.fontSize).toBe('1rem');
    }
  });

  it('miss renders MISS in the dodge color with no digits', () => {
    const el = renderVariant('miss', 30);
    expect(el.textContent).toBe('MISS');
    expect(el.style.fontSize).toBe('1rem');
    expect(el.style.color).toMatch(/#E5E8E8|rgb\(229, 232, 232\)/i);
  });

  it.each([
    ['silenced', 'SILENCED', /#ff6b6b|rgb\(255, 107, 107\)/i],
    ['drained', 'DRAINED', /#eab308|rgb\(234, 179, 8\)/i],
  ] as const)('%s renders %s with no digits', (type, text, color) => {
    const el = renderVariant(type, 30);
    expect(el.textContent).toBe(text);
    expect(el.style.fontSize).toBe('1rem');
    expect(el.style.color).toMatch(color);
  });

  describe('onComplete', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('fires after duration', () => {
      const onComplete = vi.fn();
      render(
        <FloatingDamage amount={1} startPosition={{ x: 0, y: 0 }} onComplete={onComplete} duration={500} type="crit" />
      );
      expect(onComplete).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(onComplete).toHaveBeenCalledTimes(1);
    });
  });
});

describe('useGameState effect slices', () => {
  beforeEach(() => {
    useGameState.setState({ dodges: {}, bossCrit: null, activeEffects: {} });
  });
  afterEach(() => vi.useRealTimers());

  it('showDodge and showBossCrit store popups', () => {
    useGameState.getState().showDodge('p1', { id: 'd1' });
    useGameState.getState().showBossCrit({ id: 'c1', amount: 40 });
    expect(useGameState.getState().dodges.p1).toEqual({ id: 'd1' });
    expect(useGameState.getState().bossCrit).toEqual({ id: 'c1', amount: 40 });
  });

  it('applyEffect uses the client clock and replaces same effectType', () => {
    vi.useFakeTimers();
    vi.setSystemTime(100_000);
    const { applyEffect } = useGameState.getState();
    applyEffect('p1', { effectType: 'dodge', value: 50, durationMs: 10000, remainingMs: 6000 });
    const [e] = useGameState.getState().activeEffects.p1;
    expect(e.startedAt).toBe(96_000);
    expect(e.expiresAt).toBe(106_000);

    applyEffect('p1', { effectType: 'dodge', value: 60, durationMs: 10000, remainingMs: 10000 });
    const list = useGameState.getState().activeEffects.p1;
    expect(list).toHaveLength(1);
    expect(list[0].value).toBe(60);
  });

  it('expireEffect removes the effect', () => {
    const s = useGameState.getState();
    s.applyEffect('p1', { effectType: 'dodge', value: 50, durationMs: 10000, remainingMs: 6000 });
    s.expireEffect('p1', 'dodge');
    expect(useGameState.getState().activeEffects.p1 ?? []).toHaveLength(0);
  });

  it('hydrateEffects replaces the whole map', () => {
    useGameState.getState().applyEffect('stale', { effectType: 'dodge', value: 1, durationMs: 1000, remainingMs: 500 });
    useGameState.getState().hydrateEffects([
      { targetKind: 'boss', effectType: 'attack_slow', value: 30, remainingMs: 4000, durationMs: 8000 },
      { targetKind: 'player', playerId: 'p2', effectType: 'shield', value: 20, remainingMs: 2000, durationMs: 5000 },
    ] as any);
    const fx = useGameState.getState().activeEffects;
    expect(Object.keys(fx).sort()).toEqual([BOSS_EFFECT_KEY, 'p2'].sort());
    expect(fx[BOSS_EFFECT_KEY][0].effectType).toBe('attack_slow');
    expect(fx.p2[0].effectType).toBe('shield');
  });

  it('clearAll resets the slices', () => {
    const s = useGameState.getState();
    s.showDodge('p1', { id: 'd1' });
    s.showBossCrit({ id: 'c1', amount: 1 });
    s.applyEffect('p1', { effectType: 'dodge', value: 1, durationMs: 10, remainingMs: 5 });
    s.clearAll();
    const n = useGameState.getState();
    expect(n.dodges).toEqual({});
    expect(n.bossCrit).toBeNull();
    expect(n.activeEffects).toEqual({});
  });
});
