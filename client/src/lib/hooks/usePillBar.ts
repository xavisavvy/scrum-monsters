import { useEffect, type RefObject } from 'react';

/**
 * CSS variables published while a sticky bottom action bar is up. The
 * app-wide connection pill reads them to sit inside the bar, vertically
 * centred, instead of floating over its buttons. The bar reserves room for
 * the pill on both sides (`--pill-room`, see PILL_BAR_CLASS).
 */
export const END_SCREEN_BAR_VAR = '--end-screen-bar-h';
export const END_SCREEN_PILL_SHIFT_VAR = '--end-screen-pill-shift';

/** --pill-room: the connection pill's width plus gaps (icon only below sm). */
export const PILL_BAR_CLASS = '[--pill-room:56px] sm:[--pill-room:136px]';
export const PILL_BAR_PADDING = {
  paddingLeft: 'max(16px, env(safe-area-inset-left), var(--pill-room))',
  paddingRight: 'max(16px, env(safe-area-inset-right), var(--pill-room))',
} as const;

/** Publish `navRef`'s height for the connection pill while `active`. */
export function usePillBar(navRef: RefObject<HTMLElement | null>, active = true): void {
  useEffect(() => {
    const nav = navRef.current;
    const root = document.documentElement;
    if (!active || !nav) return;
    const publish = () => root.style.setProperty(END_SCREEN_BAR_VAR, `${nav.offsetHeight}px`);
    publish();
    root.style.setProperty(END_SCREEN_PILL_SHIFT_VAR, '50%');
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publish);
    // The border box: a turned phone changes only the safe-area padding.
    observer?.observe(nav, { box: 'border-box' });
    return () => {
      observer?.disconnect();
      root.style.removeProperty(END_SCREEN_BAR_VAR);
      root.style.removeProperty(END_SCREEN_PILL_SHIFT_VAR);
    };
  }, [navRef, active]);
}


/**
 * Hide the connected "Online" pill (CSS in retro.css) while a screen that scrolls
 * content under it is mounted. Reconnecting, failed and issue states stay visible.
 */
export function useQuietConnectedPill(active = true): void {
  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    root.dataset.connectionPill = 'quiet';
    return () => {
      delete root.dataset.connectionPill;
    };
  }, [active]);
}

/**
 * Phone bars: the badge is hidden while connected, so they keep their full
 * width. A connection problem shows as a 44px icon at the bar's right end, and
 * `usePublishPillProblem` then makes room for it there.
 */
export const PHONE_PILL_ROOM_VAR = '--phone-pill-room';
export const PHONE_PILL_PADDING = {
  paddingRight: `max(8px, calc(var(--safe-right, 0px) + var(${PHONE_PILL_ROOM_VAR}, 0px)))`,
} as const;

/** Publish a phone's connection problem on the root element while `problem`. */
export function usePublishPillProblem(problem: boolean): void {
  useEffect(() => {
    if (!problem) return;
    const root = document.documentElement;
    root.dataset.connectionProblem = 'true';
    // 44px icon with a 4px gap on each side.
    root.style.setProperty(PHONE_PILL_ROOM_VAR, '52px');
    return () => {
      delete root.dataset.connectionProblem;
      root.style.removeProperty(PHONE_PILL_ROOM_VAR);
    };
  }, [problem]);
}
