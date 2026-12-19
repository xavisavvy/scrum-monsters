import { useEffect, useState } from 'react';
import { getTableLayout, WIDE_COMPACT_MAX_PX, type TableLayout } from './tableGeometry';

export interface TableLayoutState {
  layout: TableLayout;
  /** A wide table under WIDE_COMPACT_MAX_PX: taller oval, smaller seats. */
  compact: boolean;
}

function measure(width: number): TableLayoutState {
  const layout = getTableLayout(width, viewport());
  return { layout, compact: layout === 'wide' && width < WIDE_COMPACT_MAX_PX };
}

function viewport(): { width: number; height: number } | undefined {
  return typeof window === 'undefined'
    ? undefined
    : { width: window.innerWidth, height: window.innerHeight };
}

/**
 * Table layout from the container width and the screen shape: wide at 640px and
 * up, and on landscape screens down to 576px; otherwise the tall phone oval.
 * Wide tables under 800px are compact.
 */
export function useTableLayout(): [TableLayoutState, (el: HTMLElement | null) => void] {
  const [state, setState] = useState<TableLayoutState>(() =>
    measure(typeof window === 'undefined' ? 1024 : window.innerWidth),
  );
  // A callback ref, not a RefObject: the table renders nothing until the lobby
  // arrives, so the container can appear after mount and must be observed then.
  const [el, setEl] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (!el) return;
    const update = () => {
      const width = el.getBoundingClientRect().width;
      if (width <= 0) return;
      const next = measure(width);
      setState((prev) =>
        prev.layout === next.layout && prev.compact === next.compact ? prev : next,
      );
    };
    update();
    // A rotation changes the viewport height without always resizing the
    // container, and a resize event can arrive before the new height does, so
    // also re-measure when the screen orientation flips.
    window.addEventListener('resize', update);
    const orientation =
      typeof window.matchMedia === 'function' ? window.matchMedia('(orientation: landscape)') : null;
    orientation?.addEventListener?.('change', update);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(el);
    return () => {
      window.removeEventListener('resize', update);
      orientation?.removeEventListener?.('change', update);
      observer?.disconnect();
    };
  }, [el]);

  return [state, setEl];
}
