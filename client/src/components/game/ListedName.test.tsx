import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ListedName } from './ListedName';
import { HOLD_MS } from './phone/useHold';

const LONG = 'Maximiliane Featherstonehaughs';

describe('ListedName', () => {
  let textWidth = 200;
  beforeEach(() => {
    textWidth = 200;
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(80);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(() => textWidth);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const rowClick = vi.fn();
  const show = (name = LONG) => {
    rowClick.mockClear();
    render(
      <div onClick={rowClick}>
        <ListedName name={name} />
      </div>,
    );
  };
  const button = () => screen.getByRole('button', { name: `Show full name: ${LONG}` });
  const full = () => screen.queryByTestId('listed-name-full');

  it('leaves a name that fits as plain text, and its row clickable', () => {
    textWidth = 80;
    show('Sam');
    expect(screen.queryByRole('button')).toBeNull();
    fireEvent.click(screen.getByText('Sam'));
    expect(rowClick).toHaveBeenCalledTimes(1);
    expect(full()).toBeNull();
  });

  it('a tap shows the full name, another hides it, and the row stays out of it', () => {
    show();
    fireEvent.click(button());
    expect(full()?.textContent).toBe(LONG);
    fireEvent.click(full()!);
    expect(full()).not.toBeNull();
    fireEvent.click(button());
    expect(full()).toBeNull();
    expect(rowClick).not.toHaveBeenCalled();
  });

  it('a long press shows it and it stays after letting go', () => {
    vi.useFakeTimers();
    show();
    fireEvent.pointerDown(button(), { button: 0 });
    act(() => void vi.advanceTimersByTime(HOLD_MS));
    expect(full()?.textContent).toBe(LONG);
    fireEvent.pointerUp(button());
    fireEvent.click(button(), { detail: 1 });
    expect(full()).not.toBeNull();
  });

  it.each(['Enter', ' '])('the key "%s" shows it, Escape hides it', (key) => {
    show();
    fireEvent.keyDown(button(), { key });
    expect(full()).not.toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(full()).toBeNull();
  });

  it('carries the whole name for pointing at it', () => {
    show();
    expect(button().getAttribute('title')).toBe(LONG);
  });
});
