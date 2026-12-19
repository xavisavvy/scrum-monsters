import { useEffect, useState, type RefObject } from 'react';
import { getTableLayout, type TableLayout } from './tableGeometry';

/** Table layout from the container width (>= 640px wide, below that portrait). */
export function useTableLayout(ref: RefObject<HTMLElement | null>): TableLayout {
  const [layout, setLayout] = useState<TableLayout>(() =>
    getTableLayout(typeof window === 'undefined' ? 1024 : window.innerWidth),
  );

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (typeof width === 'number' && width > 0) setLayout(getTableLayout(width));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  return layout;
}
