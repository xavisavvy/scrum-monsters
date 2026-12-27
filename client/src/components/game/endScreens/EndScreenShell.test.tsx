import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useReducedMotion } from 'framer-motion';
import { MOBILE_QUERY } from '@/hooks/use-is-mobile';
import { EndScreenShell, getEndScreenFade, END_SCREEN_BAR_VAR, END_SCREEN_PILL_SHIFT_VAR } from './EndScreenShell';

vi.mock('@/components/ui/MusicControls', () => ({
  MusicControls: () => <div data-testid="music-controls" />,
}));
vi.mock('@/components/ui/CinematicBackground', () => ({
  CinematicBackground: () => <div data-testid="cinematic-bg" />,
}));
vi.mock('framer-motion', async (orig) => ({
  ...(await orig<typeof import('framer-motion')>()),
  useReducedMotion: vi.fn(),
  // Plain div that shows the initial opacity; avoids happy-dom animation cancel errors.
  motion: {
    div: ({ initial, animate, transition, ...rest }: any) => (
      <div {...rest} style={{ opacity: initial?.opacity }} />
    ),
  },
}));

function renderShell() {
  return render(
    <EndScreenShell title="Victory" testId="shell" actions={<button>Go</button>}>
      <p>body</p>
    </EndScreenShell>,
  );
}

describe('EndScreenShell', () => {
  beforeEach(() => {
    vi.mocked(useReducedMotion).mockReturnValue(false);
  });

  it('is a viewport-height scroll container, not the battle screen', () => {
    const { container } = renderShell();
    const main = screen.getByTestId('shell');
    expect(main.tagName).toBe('MAIN');
    expect(main.className).toContain('h-screen');
    expect(main.className).toContain('overflow-y-auto');
    // happy-dom's CSS parser drops the dvh unit, so pin it in the source instead.
    expect(readFileSync(resolve(__dirname, 'EndScreenShell.tsx'), 'utf8')).toContain("height: '100dvh'");
    expect(container.querySelector('.battle-screen')).toBeNull();
    expect(document.body.classList.contains('battle-mode-no-scroll')).toBe(false);
  });

  it('renders an sr-only live h1 with the title', () => {
    renderShell();
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.className).toContain('sr-only');
    expect(h1.getAttribute('aria-live')).toBe('polite');
    expect(h1.textContent).toBe('Victory');
  });

  it('renders a sticky Actions nav containing the actions', () => {
    renderShell();
    const nav = screen.getByRole('navigation', { name: 'Actions' });
    expect(nav.className).toContain('sticky');
    expect(nav.className).toContain('bottom-0');
    expect(nav.textContent).toContain('Go');
  });

  it('keeps the action bar fully opaque so content never shows through', () => {
    renderShell();
    const nav = screen.getByRole('navigation', { name: 'Actions' });
    expect(nav.style.backgroundColor).toMatch(/^(#16213e|rgb\(22, 33, 62\))$/);
  });

  it('lets the music controls scroll away instead of floating over content', () => {
    renderShell();
    const wrapper = screen.getByTestId('music-controls').parentElement!;
    expect(wrapper.className).toContain('absolute');
    expect(wrapper.className).not.toContain('fixed');
  });

  it('publishes the bar height for the connection pill and clears it on unmount', () => {
    const root = document.documentElement;
    const { unmount } = renderShell();
    expect(root.style.getPropertyValue(END_SCREEN_BAR_VAR)).toMatch(/^\d+px$/);
    expect(root.style.getPropertyValue(END_SCREEN_PILL_SHIFT_VAR)).toBe('50%');
    unmount();
    expect(root.style.getPropertyValue(END_SCREEN_BAR_VAR)).toBe('');
    expect(root.style.getPropertyValue(END_SCREEN_PILL_SHIFT_VAR)).toBe('');
  });

  it('reserves room for the connection pill on both sides of the action bar', () => {
    renderShell();
    const nav = screen.getByRole('navigation', { name: 'Actions' });
    expect(nav.className).toContain('[--pill-room:56px]');
    expect(nav.className).toContain('sm:[--pill-room:136px]');
    // happy-dom drops max()/var() padding values, so pin them in the source.
    const src = readFileSync(resolve(__dirname, '../../../lib/hooks/usePillBar.ts'), 'utf8');
    expect(src).toContain("paddingLeft: 'max(16px, env(safe-area-inset-left), var(--pill-room))'");
    expect(src).toContain("paddingRight: 'max(16px, env(safe-area-inset-right), var(--pill-room))'");
  });

  it('renders music controls and the cinematic background', () => {
    renderShell();
    expect(screen.getByTestId('music-controls')).toBeTruthy();
    expect(screen.getByTestId('cinematic-bg')).toBeTruthy();
  });

  it('getEndScreenFade honours reduced motion', () => {
    expect(getEndScreenFade(false)).toEqual({
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      transition: { duration: 0.25 },
    });
    const r = getEndScreenFade(true);
    expect(r.initial.opacity).toBe(1);
    expect(r.transition.duration).toBe(0);
  });

  it('starts at opacity 1 when reduced motion, 0 otherwise', () => {
    vi.mocked(useReducedMotion).mockReturnValue(true);
    const { unmount } = renderShell();
    expect(screen.getByTestId('end-screen-content').style.opacity).toBe('1');
    unmount();
    vi.mocked(useReducedMotion).mockReturnValue(false);
    renderShell();
    expect(screen.getByTestId('end-screen-content').style.opacity).toBe('0');
  });
});

/** Makes useIsMobile() true, as on a phone. Returns the undo. */
function onPhone(): () => void {
  const real = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query === MOBILE_QUERY,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  })) as unknown as typeof window.matchMedia;
  return () => {
    window.matchMedia = real;
  };
}

/** The buttons of the bottom bar. */
const barButtons = () =>
  within(screen.getByRole('navigation', { name: 'Actions' }))
    .queryAllByRole('button')
    .map((b) => b.textContent);

describe('EndScreenShell on a phone', () => {
  let restore: () => void;
  beforeEach(() => {
    restore = onPhone();
  });
  afterEach(() => restore());

  function renderPhone() {
    return render(
      <EndScreenShell
        title="Victory"
        testId="shell"
        actions={<button>Desk</button>}
        phoneAction={<button>Go</button>}
        phoneMenu={<button>Menu</button>}
      >
        <p>body</p>
      </EndScreenShell>,
    );
  }

  it('shows the one phone button and the menu instead of the actions and corner controls', () => {
    renderPhone();
    expect(barButtons()).toEqual(['Go']);
    expect(screen.queryByText('Desk')).toBeNull();
    expect(screen.queryByTestId('music-controls')).toBeNull();
    const scroll = screen.getByTestId('end-screen-scroll');
    expect(scroll.contains(screen.getByRole('button', { name: 'Menu' }))).toBe(true);
    expect(scroll.contains(screen.getByRole('navigation', { name: 'Actions' }))).toBe(false);
  });

  it('says where toasts go and publishes the bar height, and clears both on unmount', () => {
    const root = document.documentElement;
    const { unmount } = renderPhone();
    expect(root.style.getPropertyValue('--phone-toast-top')).toMatch(/px$/);
    expect(root.style.getPropertyValue(END_SCREEN_BAR_VAR)).toMatch(/^\d+px$/);
    unmount();
    expect(root.style.getPropertyValue('--phone-toast-top')).toBe('');
    expect(root.style.getPropertyValue(END_SCREEN_BAR_VAR)).toBe('');
  });
});
