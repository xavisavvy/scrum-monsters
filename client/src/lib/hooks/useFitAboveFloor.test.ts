import { describe, it, expect, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useFitAboveFloor, TAVERN_FLOOR_CLEARANCE_PX } from './useFitAboveFloor';

function elAt(top: number) {
  const el = document.createElement('div');
  el.getBoundingClientRect = () => ({ top, bottom: top, left: 0, right: 0, width: 0, height: 0, x: 0, y: top, toJSON: () => ({}) });
  return { current: el };
}

function setViewport(w: number, h: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
}

describe('useFitAboveFloor', () => {
  afterEach(() => setViewport(1024, 768));

  it('caps the list so the card ends above the tavern floor (1280x800)', () => {
    setViewport(1280, 800);
    const { result } = renderHook(() => useFitAboveFloor(elAt(300), 24, []));
    expect(result.current).toBe(800 - 300 - 24 - TAVERN_FLOOR_CLEARANCE_PX);
  });

  it('applies no cap on narrow (single-column) layouts', () => {
    setViewport(800, 900);
    const { result } = renderHook(() => useFitAboveFloor(elAt(300), 24, []));
    expect(result.current).toBeUndefined();
  });

  it('applies no cap when the room left would be too small to use', () => {
    setViewport(1280, 500);
    const { result } = renderHook(() => useFitAboveFloor(elAt(300), 24, []));
    expect(result.current).toBeUndefined();
  });
});
