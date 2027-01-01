import { useItemStore } from '@/lib/stores/useItemStore';

/**
 * Reads out an item you got. GamePage keeps this one region mounted on every
 * screen: items are awarded as a ticket closes, when the battle screen is gone.
 */
export function ItemAnnouncer() {
  const announcement = useItemStore(s => s.announcement);
  return <span role="status" className="sr-only" data-testid="item-announcer">{announcement}</span>;
}
