import { useRef, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { CinematicBackground } from '@/components/ui/CinematicBackground';
import { MusicControls } from '@/components/ui/MusicControls';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { usePhoneToastArea } from '@/lib/hooks/usePhoneToastArea';
import { PHONE_PILL_PADDING, PILL_BAR_CLASS, PILL_BAR_PADDING, usePillBar } from '@/lib/hooks/usePillBar';
import '../phone/phone-results.css';

/** Battle-mode slots (D-03). Every end screen accepts all four; absent slots render nothing. */
export type EndScreenSlotProps = {
  art?: ReactNode;
  headline?: ReactNode;
  subhead?: ReactNode;
  report?: ReactNode;
};

/**
 * CSS variables published while an end screen is up (see usePillBar): the
 * connection pill sits inside the action bar instead of over its buttons.
 */
export { END_SCREEN_BAR_VAR, END_SCREEN_PILL_SHIFT_VAR } from '@/lib/hooks/usePillBar';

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
  /** Phones: the one button of the bottom bar, in place of `actions`. */
  phoneAction?: ReactNode;
  /** Phones: the menu button, in place of the corner music controls. */
  phoneMenu?: ReactNode;
  children: ReactNode;
}

/**
 * Where toasts go on a phone: below the menu button. A box of its own, because
 * the content scrolls and the toasts must not move with it.
 */
function PhoneToastArea() {
  const ref = useRef<HTMLDivElement>(null);
  usePhoneToastArea(ref);
  return (
    <div
      ref={ref}
      data-testid="end-screen-toast-area"
      aria-hidden="true"
      className="pointer-events-none absolute h-0"
      style={{ top: 'calc(var(--safe-top) + 56px)', left: 'var(--safe-left)', right: 'var(--safe-right)' }}
    />
  );
}

/**
 * Layout shell for every end screen: a real viewport-height scroll container
 * (D-02), a sticky bottom action bar (D-06), backdrop and music controls (D-17).
 * The bar is opaque so scrolled content never shows through it.
 * On phones the content scrolls above a slim bar that holds one button, so
 * nothing is ever behind the bar.
 */
export function EndScreenShell({
  title,
  testId,
  actions,
  phoneAction,
  phoneMenu,
  children,
}: EndScreenShellProps) {
  const isMobile = useIsMobile();
  const reduced = useReducedMotion() ?? false;
  const navRef = useRef<HTMLElement>(null);
  usePillBar(navRef);

  if (isMobile) {
    return (
      <main
        data-testid={testId}
        className="phone-results relative flex h-screen flex-col overflow-hidden"
        style={{ height: '100dvh' }}
      >
        <CinematicBackground />
        <h1 className="sr-only" aria-live="polite">
          {title}
        </h1>
        <PhoneToastArea />
        {/* Starts under the notch, so nothing scrolls behind the status bar. */}
        <div
          data-testid="end-screen-scroll"
          className="relative z-20 min-h-0 flex-1 overflow-y-auto"
          style={{ marginTop: 'var(--safe-top)' }}
        >
          {/* Scrolls away with the top of the page, like the corner controls. */}
          <div
            className="absolute z-40"
            style={{ top: 6, right: 'calc(var(--safe-right) + 8px)' }}
          >
            {phoneMenu}
          </div>
          <motion.div
            data-testid="end-screen-content"
            className="mx-auto w-full max-w-4xl space-y-4 pb-4"
            style={{
              paddingTop: 56,
              paddingLeft: 'max(16px, var(--safe-left))',
              paddingRight: 'max(16px, var(--safe-right))',
            }}
            {...getEndScreenFade(reduced)}
          >
            {children}
          </motion.div>
        </div>
        <nav
          ref={navRef}
          aria-label="Actions"
          className="phone-bar relative z-30 flex w-full shrink-0 items-center justify-center text-center"
          style={{
            height: 'calc(60px + var(--safe-bottom))',
            paddingLeft: 'max(8px, var(--safe-left))',
            ...PHONE_PILL_PADDING,
          }}
        >
          {phoneAction}
        </nav>
      </main>
    );
  }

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
          className={`sticky bottom-0 z-30 w-full border-t-2 border-[#333366] ${PILL_BAR_CLASS}`}
          style={{
            backgroundColor: '#16213e',
            paddingTop: '8px',
            paddingBottom: 'max(8px, env(safe-area-inset-bottom))',
            ...PILL_BAR_PADDING,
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
