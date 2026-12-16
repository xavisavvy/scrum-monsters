import { useLayoutEffect, useState, type RefObject } from 'react';

/** Room the lobby's tavern floor needs: avatar sprites plus their name tags. */
export const TAVERN_FLOOR_CLEARANCE_PX = 120;
/** Below this the list keeps its natural height and the page scrolls instead. */
const MIN_LIST_HEIGHT_PX = 160;
/** Single-column (narrow) layouts scroll the page; only the two-column layout is capped. */
const MIN_WIDTH_PX = 1024;

/**
 * Max height for a list so the card holding it stops above the fixed tavern
 * floor, where the avatars and their name tags are. Without it, the Battle Teams
 * card grew over the floor once a team wrapped to a second row, hiding the name
 * tags (walkthrough 55.1). Returns undefined when no cap applies.
 *
 * `bottomPaddingPx` is the space between the list and the card's bottom edge.
 * `deps` should change whenever the list or the content above it changes size.
 */
export function useFitAboveFloor(
  ref: RefObject<HTMLElement | null>,
  bottomPaddingPx: number,
  deps: ReadonlyArray<unknown>,
): number | undefined {
  const [maxHeight, setMaxHeight] = useState<number | undefined>(undefined);

  useLayoutEffect(() => {
    const update = () => {
      const el = ref.current;
      if (!el || window.innerWidth < MIN_WIDTH_PX) {
        setMaxHeight(undefined);
        return;
      }
      const topOnPage = el.getBoundingClientRect().top + window.scrollY;
      const room = window.innerHeight - topOnPage - bottomPaddingPx - TAVERN_FLOOR_CLEARANCE_PX;
      setMaxHeight(room >= MIN_LIST_HEIGHT_PX ? Math.floor(room) : undefined);
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [ref, bottomPaddingPx, ...deps]);

  return maxHeight;
}
