import { useState } from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useTableLayout } from './useTableLayout';

let containerWidth = 295;

function setViewport(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
}

/** Renders nothing at first, like SimpleTable before the lobby arrives. */
function Probe() {
  const [ready, setReady] = useState(false);
  const [{ layout, compact }, ref] = useTableLayout();
  return (
    <>
      <button onClick={() => setReady(true)}>ready</button>
      <span data-testid="layout">{`${layout}${compact ? ' compact' : ''}`}</span>
      {ready && (
        <div
          ref={(el) => {
            if (el) el.getBoundingClientRect = () => ({ width: containerWidth }) as DOMRect;
            ref(el);
          }}
        />
      )}
    </>
  );
}

describe('useTableLayout', () => {
  afterEach(() => {
    setViewport(1024, 768);
    vi.restoreAllMocks();
  });

  it('follows a rotation when the container appears after mount', () => {
    setViewport(375, 812);
    containerWidth = 295;
    render(<Probe />);
    act(() => screen.getByText('ready').click());
    expect(screen.getByTestId('layout').textContent).toBe('portrait');

    setViewport(667, 375);
    containerWidth = 619;
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(screen.getByTestId('layout').textContent).toBe('wide compact');

    setViewport(375, 812);
    containerWidth = 295;
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(screen.getByTestId('layout').textContent).toBe('portrait');
  });

  it('uses the full wide table at desktop widths', () => {
    setViewport(1280, 800);
    containerWidth = 976;
    render(<Probe />);
    act(() => screen.getByText('ready').click());
    expect(screen.getByTestId('layout').textContent).toBe('wide');
  });
});
