/** Longer than a double tap, shorter than a tap meant for what comes next. */
export const DOUBLE_TAP_GUARD_MS = 500;

let timer: ReturnType<typeof setTimeout> | null = null;

function swallow(e: Event) {
  // A keyboard press arrives as a click without a pointer; leave it alone.
  if (e.type === 'click' && (e as MouseEvent).detail === 0) return;
  e.preventDefault();
  e.stopImmediatePropagation();
}

/**
 * Ignore taps for a moment. For a button that goes away when pressed and has
 * another button under it: the second half of a double tap would press that
 * one. Not tied to a component, because the caller may unmount right away.
 */
export function ignoreTapsBriefly(ms = DOUBLE_TAP_GUARD_MS): void {
  if (timer) clearTimeout(timer);
  window.addEventListener('pointerdown', swallow, true);
  window.addEventListener('click', swallow, true);
  timer = setTimeout(() => {
    timer = null;
    window.removeEventListener('pointerdown', swallow, true);
    window.removeEventListener('click', swallow, true);
  }, ms);
}
