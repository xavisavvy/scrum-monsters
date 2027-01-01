import { useIsMobile } from '@/hooks/use-is-mobile';
import { useItemStore } from '@/lib/stores/useItemStore';

/**
 * Reads out an item you got, on phones. GamePage keeps it mounted: items are
 * awarded as a ticket closes, when the battle screen and its buttons are gone.
 * Phones only, as the desktop battle has its own.
 */
export function ItemAnnouncer() {
  const isMobile = useIsMobile();
  const announcement = useItemStore(s => s.announcement);
  if (!isMobile) return null;
  return <span role="status" className="sr-only" data-testid="item-announcer">{announcement}</span>;
}
