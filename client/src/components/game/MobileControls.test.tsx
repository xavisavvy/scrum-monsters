import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionPad, Dpad, MobileControls } from './MobileControls';

const ARROWS = [
  ['Walk left', 'ArrowLeft'],
  ['Walk right', 'ArrowRight'],
  ['Up', 'ArrowUp'],
  ['Down', 'ArrowDown'],
] as const;

const button = (name: string) => screen.getByRole('button', { name });

function handlers() {
  return { onKeyDown: vi.fn(), onKeyUp: vi.fn() };
}

describe('MobileControls', () => {
  const capture = vi.fn();
  const original = HTMLElement.prototype.setPointerCapture;
  beforeEach(() => {
    capture.mockClear();
    HTMLElement.prototype.setPointerCapture = capture;
  });
  afterEach(() => {
    HTMLElement.prototype.setPointerCapture = original;
  });

  it.each(ARROWS)('%s presses and releases %s', (name, code) => {
    const h = handlers();
    render(<MobileControls {...h} isActive />);
    fireEvent.pointerDown(button(name));
    expect(h.onKeyDown).toHaveBeenCalledWith(code);
    fireEvent.pointerUp(button(name));
    expect(h.onKeyUp).toHaveBeenCalledWith(code);
  });

  it('ends the walk when the pointer is cancelled', () => {
    const h = handlers();
    render(<MobileControls {...h} isActive />);
    fireEvent.pointerDown(button('Walk left'));
    fireEvent.pointerCancel(button('Walk left'));
    expect(h.onKeyUp).toHaveBeenCalledWith('ArrowLeft');
  });

  // Capture is what makes the browser send the release to the button after the finger slid off it.
  it('captures the pointer on press, so a release outside the button ends the walk', () => {
    const h = handlers();
    render(<MobileControls {...h} isActive />);
    const left = button('Walk left');
    fireEvent.pointerDown(left, { pointerId: 7 });
    expect(capture).toHaveBeenCalledWith(7);
    expect(capture.mock.contexts[0]).toBe(left);
    fireEvent.pointerUp(left, { pointerId: 7, clientX: 900, clientY: 900 });
    expect(h.onKeyUp).toHaveBeenCalledWith('ArrowLeft');
  });

  it('keeps the browser from scrolling or zooming on a press', () => {
    render(<MobileControls {...handlers()} isActive />);
    for (const [name] of ARROWS) {
      expect(button(name).style.touchAction).toBe('none');
      expect(fireEvent.pointerDown(button(name))).toBe(false);
    }
  });

  it('does nothing for a disabled code', () => {
    const h = handlers();
    render(<ActionPad {...h} actionButtons={[{ label: 'JUMP', code: 'Space' }]} disabledCodes={['Space']} />);
    fireEvent.pointerDown(button('JUMP'));
    expect(h.onKeyDown).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
    expect(button('JUMP').getAttribute('aria-disabled')).toBe('true');
  });

  it('marks only the locked button, and still lets a held one go', () => {
    const h = handlers();
    render(<MobileControls {...h} isActive disabledCodes={['KeyQ']} />);
    const special = button('SPECIAL');
    expect(special.getAttribute('aria-disabled')).toBe('true');
    expect(special.className).toContain('opacity-50');
    fireEvent.pointerDown(special);
    expect(h.onKeyDown).not.toHaveBeenCalled();
    // A release still gets through, so a button held when the lock landed isn't stuck.
    fireEvent.pointerUp(special);
    expect(h.onKeyUp).toHaveBeenCalledWith('KeyQ');

    const shoot = button('SHOOT');
    expect(shoot.getAttribute('aria-disabled')).toBeNull();
    fireEvent.pointerDown(shoot);
    expect(h.onKeyDown).toHaveBeenCalledWith('ControlLeft');
  });

  it.each([
    [undefined, 'gap-1'],
    [4, 'gap-1'],
    [8, 'gap-2'],
  ] as const)('spaces the pad by gap %s', (gap, expected) => {
    render(<Dpad {...handlers()} gap={gap} />);
    const column = button('Up').parentElement!;
    const row = button('Walk left').parentElement!;
    expect(column.classList.contains(expected)).toBe(true);
    expect(row.classList.contains(expected)).toBe(true);
  });

  it('sizes the action label, 10px unless told otherwise', () => {
    const jump = [{ label: 'JUMP', code: 'Space' }];
    const { rerender } = render(<ActionPad {...handlers()} actionButtons={jump} />);
    expect(button('JUMP').className).toContain('text-[10px]');
    rerender(<ActionPad {...handlers()} actionButtons={jump} labelClass="text-[12px]" />);
    expect(button('JUMP').className).toContain('text-[12px]');
    expect(button('JUMP').className).not.toContain('text-[10px]');
  });

  it('lets the parts be placed in the normal flow', () => {
    const { container } = render(
      <>
        <Dpad {...handlers()} />
        <ActionPad {...handlers()} />
      </>,
    );
    expect(container.querySelector('.absolute')).toBeNull();
  });
});
