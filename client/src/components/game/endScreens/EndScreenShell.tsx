import { useEffect, useRef, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { CinematicBackground } from '@/components/ui/CinematicBackground';
import { MusicControls } from '@/components/ui/MusicControls';

/** Battle-mode slots (D-03). Every end screen accepts all four; absent slots render nothing. */
export type EndScreenSlotProps = {
  art?: ReactNode;
  headline?: ReactNode;
  subhead?: ReactNode;
  report?: ReactNode;
};

/**
 * CSS variables published while an end screen is up. The app-wide connection
 * pill reads them to sit inside the action bar, vertically centred, instead of
 * floating over the buttons or the cards above the bar. The bar reserves room
 * for the pill on both sides (`--pill-room`), so its buttons stay centred and
 * never run under it.
 */
export const END_SCREEN_BAR_VAR = '--end-screen-bar-h';
export const END_SCREEN_PILL_SHIFT_VAR = '--end-screen-pill-shift';

/** Fade-in props for the shell content (D-19). Instant when reduced motion is on. */
export function getEndScreenFade(reduced: boolean) {
  return {
    initial: { opacity: reduced ? 1 : 0 },
    animate: { opacity: 1 },
    transition: { duration: reduced ? 0 : 0.25 },
  };
}

interface EndScreenShellProps {
  title: string;
  testId: string;
  actions: ReactNode;
  children: ReactNode;
}

/**
 * Layout shell for every end screen: a real viewport-height scroll container
 * (D-02), a sticky bottom action bar (D-06), backdrop and music controls (D-17).
 * The bar is opaque so scrolled content never shows through it.
 */
export function EndScreenShell({ title, testId, actions, children }: EndScreenShellProps) {
  const reduced = useReducedMotion() ?? false;
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const nav = navRef.current;
    const root = document.documentElement;
    if (!nav) return;
    const publish = () => root.style.setProperty(END_SCREEN_BAR_VAR, `${nav.offsetHeight}px`);
    publish();
    root.style.setProperty(END_SCREEN_PILL_SHIFT_VAR, '50%');
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publish);
    observer?.observe(nav);
    return () => {
      observer?.disconnect();
      root.style.removeProperty(END_SCREEN_BAR_VAR);
      root.style.removeProperty(END_SCREEN_PILL_SHIFT_VAR);
    };
  }, []);

  return (
    <main
      data-testid={testId}
      className="relative h-screen overflow-y-auto"
      style={{ height: '100dvh' }}
    >
      <CinematicBackground />
      <h1 className="sr-only" aria-live="polite">
        {title}
      </h1>
      <motion.div
        data-testid="end-screen-content"
        className="relative z-20 flex min-h-full flex-col"
        {...getEndScreenFade(reduced)}
      >
        <div className="flex-1 w-full max-w-4xl mx-auto p-6 pb-6 space-y-6 [@media(max-height:499px)]:p-4 [@media(max-height:499px)]:pt-16">
          {children}
        </div>
        <nav
          ref={navRef}
          aria-label="Actions"
          // --pill-room: the connection pill's width plus gaps (icon only below sm).
          className="sticky bottom-0 z-30 w-full border-t-2 border-[#333366] [--pill-room:56px] sm:[--pill-room:136px]"
          style={{
            backgroundColor: '#16213e',
            paddingTop: '8px',
            paddingBottom: 'max(8px, env(safe-area-inset-bottom))',
            paddingLeft: 'max(16px, env(safe-area-inset-left), var(--pill-room))',
            paddingRight: 'max(16px, env(safe-area-inset-right), var(--pill-room))',
          }}
        >
          <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-center gap-2">
            {actions}
          </div>
        </nav>
      </motion.div>
      {/* Absolute in the scroll root, so the controls scroll away with the
          top of the page instead of floating over the ticket cards. */}
      <div
        className="absolute z-40"
        style={{
          top: 'max(16px, env(safe-area-inset-top))',
          right: 'max(16px, env(safe-area-inset-right))',
        }}
      >
        <MusicControls />
      </div>
    </main>
  );
}
