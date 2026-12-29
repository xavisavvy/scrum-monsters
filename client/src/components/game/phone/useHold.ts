import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';

export const HOLD_MS = 400;

/**
 * Tells a press and hold from a tap. onHold(true) after HOLD_MS, onHold(false)
 * on release. The click that a held press ends with is swallowed.
 */
export function useHold(onHold: ((held: boolean) => void) | undefined, onClick: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const held = useRef(false);
  const showing = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);

  const release = () => {
    clearTimeout(timer.current);
    if (showing.current) onHold?.(false);
    showing.current = false;
  };

  return {
    onPointerDown: (e: PointerEvent) => {
      release();
      held.current = false;
      if (!onHold || e.button !== 0) return;
      timer.current = setTimeout(() => {
        held.current = true;
        showing.current = true;
        onHold(true);
      }, HOLD_MS);
    },
    onPointerUp: release,
    onPointerCancel: release,
    onPointerLeave: release,
    // Android opens a menu on a long press.
    onContextMenu: (e: MouseEvent) => e.preventDefault(),
    onClick: (e: MouseEvent) => {
      // detail 0 is the keyboard or a screen reader.
      if (held.current && e.detail !== 0) return;
      onClick();
    },
  };
}
