import { useEffect, type RefObject } from 'react';

const VARS = ['--phone-toast-top', '--phone-toast-left', '--phone-toast-width'] as const;

/**
 * Where toasts may appear on a phone: over `ref`'s element (the boss or content
 * area below the header). The Toaster (ui/sonner.tsx) reads these root
 * variables. One screen uses this at a time.
 */
export function usePhoneToastArea(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const root = document.documentElement;
    const publish = () => {
      const { top, left, width } = element.getBoundingClientRect();
      [top, left, width].forEach((value, i) => root.style.setProperty(VARS[i], `${value}px`));
    };
    publish();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publish);
    observer?.observe(element);
    // Turning the phone can move the element without changing its size.
    window.addEventListener('resize', publish);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', publish);
      VARS.forEach((name) => root.style.removeProperty(name));
    };
  }, [ref]);
}
