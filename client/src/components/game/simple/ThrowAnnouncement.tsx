import { useThrowStore } from './table/throwStore';

/**
 * What the viewer's own throw did (Phase 58, UI-SPEC Surface 11). Its own
 * component, so an announcement doesn't re-render the screen, and its own live
 * region, so it never overwrites the vote or reveal announcements.
 */
export function ThrowAnnouncement() {
  const announcement = useThrowStore((s) => s.announcement);
  return (
    <p className="sr-only" aria-live="polite" data-testid="throw-announcement">
      {announcement}
    </p>
  );
}
