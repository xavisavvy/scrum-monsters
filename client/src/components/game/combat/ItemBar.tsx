import { useLayoutEffect, useRef, type MouseEvent } from 'react';
import { toast } from 'sonner';
import { useCountPulse } from '@/lib/hooks/useCountPulse';
import { useItemRefusals } from '@/lib/hooks/useItemRefusals';
import { useItemStore, getItemDisplayInfo } from '@/lib/stores/useItemStore';
import { ITEM_ORDER, type ItemType } from '@shared/itemTypes';
import { refusalReason } from '@shared/itemCopy';

/** After the cells move, a click may be meant for the item that was there before. */
const CHANGE_GUARD_MS = 300;

function ItemCell({ itemType, count, refusal, pending, onUse }: {
  itemType: ItemType;
  count: number;
  /** Why the item can't be used right now, or null. */
  refusal: string | null;
  pending: boolean;
  onUse: (event: MouseEvent) => void;
}) {
  const pulse = useCountPulse(count);
  const info = getItemDisplayInfo(itemType);
  const held = `${info.name}, ${count} held. ${info.description}`;
  const label = refusal ? `${held}. ${refusalReason(refusal)}` : held;

  // Dims what is inside, not the cell: a faded cell lets the arena show through
  // and takes its focus outline with it.
  const dim = refusal ? 'opacity-50' : '';

  return (
    <button
      type="button"
      onClick={onUse}
      // Holding Enter must not run on into the next item when this one is used up.
      onKeyDown={event => { if (event.repeat && event.key === 'Enter') event.preventDefault(); }}
      aria-disabled={refusal ? true : undefined}
      aria-label={label}
      title={label}
      className={[
        'flex h-14 w-14 flex-col items-center justify-center rounded-lg border-2 bg-gray-900 transition-transform duration-150',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#ffd700]',
        '[@media(max-height:600px)]:h-11 [@media(max-height:600px)]:w-11',
        refusal ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-gray-800',
        pending ? 'animate-pulse' : '',
        pulse ? 'scale-110' : '',
      ].join(' ')}
      style={{ borderColor: refusal ? `${info.hex}66` : info.hex }}
    >
      <span className={`text-lg ${dim}`} aria-hidden="true">{info.icon}</span>
      <span className={`text-xs font-bold ${dim}`} style={{ color: info.hex }}>x{count}</span>
    </button>
  );
}

/**
 * The desktop item bar (D-17): the items you hold, in a fixed order, and nothing
 * at all when you hold none.
 */
export function ItemBar() {
  const inventory = useItemStore(s => s.inventory);
  const pendingItem = useItemStore(s => s.pendingItem);
  const refusals = useItemRefusals();

  // Stays mounted while empty, so the first item to appear counts as a change.
  const seen = useRef(inventory);
  const changedAt = useRef(0);
  const bar = useRef<HTMLDivElement>(null);
  /** The item last used from the keyboard. */
  const keyUsed = useRef<ItemType | null>(null);
  useLayoutEffect(() => {
    if (seen.current === inventory) return;
    seen.current = inventory;
    changedAt.current = Date.now();

    // The last one of an item takes its cell, and the focus, with it: move on to a neighbour.
    const used = keyUsed.current;
    if (!used || (inventory.get(used) ?? 0) > 0) return;
    keyUsed.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const cells = bar.current?.querySelectorAll<HTMLElement>('button');
    const place = ITEM_ORDER.slice(0, ITEM_ORDER.indexOf(used)).filter(t => (inventory.get(t) ?? 0) > 0).length;
    cells?.[Math.min(place, cells.length - 1)]?.focus();
  }, [inventory]);

  const held = ITEM_ORDER.filter(itemType => (inventory.get(itemType) ?? 0) > 0);
  if (held.length === 0) return null;

  const use = (itemType: ItemType, event: MouseEvent) => {
    // detail 0 is Enter or Space on the focused cell: aimed, so no wait.
    if (event.detail !== 0 && Date.now() - changedAt.current < CHANGE_GUARD_MS) return;
    const refusal = refusals[itemType];
    if (refusal) {
      toast.error(refusal, { id: 'item', duration: 2500 });
      return;
    }
    keyUsed.current = event.detail === 0 ? itemType : null;
    // The store sends nothing while another item is pending.
    useItemStore.getState().useItem(itemType);
  };

  return (
    <div
      ref={bar}
      // Up to 600px high, three rows of 56px would run under the bottom HUD.
      className="grid grid-cols-[repeat(3,56px)] gap-2 [@media(max-height:600px)]:grid-cols-[repeat(4,44px)] [@media(max-height:600px)]:gap-1"
      data-hint-target="item-bar"
    >
      {held.map(itemType => (
        <ItemCell
          key={itemType}
          itemType={itemType}
          count={inventory.get(itemType) ?? 0}
          refusal={refusals[itemType]}
          pending={pendingItem === itemType}
          onUse={event => use(itemType, event)}
        />
      ))}
    </div>
  );
}
