import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DOUBLE_TAP_GUARD_MS, ignoreTapsBriefly } from './ignoreTaps';

describe('ignoreTapsBriefly', () => {
  const button = document.createElement('button');
  const pressed = vi.fn();
  const tap = (detail = 1) => button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));

  beforeEach(() => {
    vi.useFakeTimers();
    pressed.mockClear();
    document.body.append(button);
    button.addEventListener('click', pressed);
  });
  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
    button.remove();
  });

  it('swallows taps until the time is over', () => {
    ignoreTapsBriefly();
    tap();
    vi.advanceTimersByTime(DOUBLE_TAP_GUARD_MS - 1);
    tap();
    expect(pressed).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    tap();
    expect(pressed).toHaveBeenCalledTimes(1);
  });

  it('starts over when called again', () => {
    ignoreTapsBriefly();
    vi.advanceTimersByTime(300);
    ignoreTapsBriefly();
    vi.advanceTimersByTime(300);
    tap();
    expect(pressed).not.toHaveBeenCalled();
  });

  it('lets a keyboard press through', () => {
    ignoreTapsBriefly();
    tap(0);
    expect(pressed).toHaveBeenCalledTimes(1);
  });
});
