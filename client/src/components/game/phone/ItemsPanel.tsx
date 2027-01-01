import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type MouseEvent } from 'react';
import { toast } from 'sonner';
import { ITEM_REFUSALS, refusalReason } from '@shared/itemCopy';
import { ITEM_ORDER, type ItemType } from '@shared/itemTypes';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useItemRefusals } from '@/lib/hooks/useItemRefusals';
import { useGameState } from '@/lib/stores/useGameState';
import { getItemDisplayInfo, useItemStore } from '@/lib/stores/useItemStore';
import { DOUBLE_TAP_GUARD_MS, ignoreTapsBriefly } from '@/lib/utils/ignoreTaps';
import './phone-actions.css';

/** What holding nothing says, here and in the ticket details. */
export const NO_ITEMS_HINT = 'You get one when a ticket closes.';

const SIDEWAYS = '(orientation: landscape)';

function onTurn(changed: () => void) {
  const query = window.matchMedia(SIDEWAYS);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
}

/** The items you hold, in display order, with their counts. */
export function useHeldItems(): Array<[ItemType, number]> {
  const inventory = useItemStore(s => s.inventory);
  return ITEM_ORDER.flatMap<[ItemType, number]>(type => {
    const count = inventory.get(type) ?? 0;
    return count > 0 ? [[type, count]] : [];
  });
}

interface PanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The rows. Mounted only while the panel is, so its guard starts with it. */
function Items({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const held = useHeldItems();
  const refusals = useItemRefusals();
  const pending = useItemStore(s => s.pendingItem !== null);
  const sendItem = useItemStore(s => s.useItem);
  const downed = useGameState(s => {
    const id = s.currentPlayer?.id;
    return !!(id && s.currentLobby?.playerCombatStates?.[id]?.isDowned);
  });

  // A tap meant for what was on screen before must not use an item: rows ignore
  // taps for a moment after they appear or move.
  const layout = `${downed}|${held.map(entry => entry.join(':')).join()}`;
  const readyAt = useRef(0);
  useLayoutEffect(() => {
    readyAt.current = Date.now() + DOUBLE_TAP_GUARD_MS;
  }, [layout]);

  const press = (type: ItemType, e: MouseEvent) => {
    // detail 0 is the keyboard or a screen reader, which can't double tap.
    if (e.detail !== 0 && Date.now() < readyAt.current) return;
    if (pending) return;
    const refusal = refusals[type];
    if (refusal) {
      // The toast is read out, so this also announces the reason.
      toast.error(refusal, { id: 'item', duration: 2500 });
      return;
    }
    sendItem(type);
    onOpenChange(false);
    ignoreTapsBriefly();
  };

  return (
    <>
      {downed && <p className="items-banner">{ITEM_REFUSALS.downed}</p>}
      {held.length === 0 ? (
        <>
          <p className="items-empty">No items yet</p>
          <p>{NO_ITEMS_HINT}</p>
        </>
      ) : (
        <ul className="items-list">
          {held.map(([type, count]) => {
            const { name, icon, description, hex } = getItemDisplayInfo(type);
            const refusal = refusals[type];
            return (
              <li key={type}>
                <button
                  type="button"
                  className="items-row phone-focus phone-tap"
                  style={{ borderLeftColor: hex }}
                  aria-disabled={refusal !== null || pending || undefined}
                  onClick={e => press(type, e)}
                >
                  <span className={`items-icon ${refusal ? 'opacity-50' : ''}`} aria-hidden="true">{icon}</span>
                  <span className="items-text">
                    <span className="items-name">{name} x{count}</span>
                    <span>{refusal ? refusalReason(refusal) : description}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/**
 * The items you hold (60 D-16). A tap uses one and closes the panel. It is
 * modal, so a tap outside only closes it.
 */
export function ItemsPanel({ open, onOpenChange }: PanelProps) {
  const inBattle = useGameState(s => s.currentLobby?.gamePhase === 'battle');
  const sideways = useSyncExternalStore(onTurn, () => window.matchMedia(SIDEWAYS).matches);
  const content = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && !inBattle) onOpenChange(false);
  }, [open, inBattle, onOpenChange]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        ref={content}
        size={sideways ? 'md' : 'sm'}
        className="items-panel"
        aria-describedby={undefined}
        // The dialog itself, so Enter can't use an item by accident.
        onOpenAutoFocus={e => {
          e.preventDefault();
          content.current?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader>
          <DialogTitle>Items</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <Items onOpenChange={onOpenChange} />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
