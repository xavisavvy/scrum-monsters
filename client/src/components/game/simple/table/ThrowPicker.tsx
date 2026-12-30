import { useId, type KeyboardEvent } from 'react';
import { THROWABLE_IDS, THROWABLE_NAMES } from '@shared/throwableTypes';
import { PixelArt } from './PixelArt';
import { ITEM_ART } from './throwArt';
import { useThrowItems } from './useThrowItems';

const ITEM_PX = 24;

function moveFocus(e: KeyboardEvent<HTMLDivElement>) {
  const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
  if (step === 0) return;
  e.preventDefault();
  const items = Array.from(e.currentTarget.querySelectorAll('button'));
  const from = items.indexOf(e.target as HTMLButtonElement);
  items[(from + step + items.length) % items.length]?.focus();
}

/**
 * The four items under a seat's full name (D-01). Mounted only while that
 * popover is open, so reading the stores here never re-renders the table.
 */
export function ThrowPicker({ targetId, onThrown }: { targetId: string; onThrown: () => void }) {
  const items = useThrowItems(targetId, onThrown);
  const reasonId = useId();
  if (!items) return null;
  const { targetName, reason, throwItem } = items;

  return (
    <div>
      <div role="group" className="flex gap-2" onKeyDown={moveFocus}>
        {THROWABLE_IDS.map((id) => (
          <button
            key={id}
            type="button"
            aria-label={`Throw ${THROWABLE_NAMES[id].toLowerCase()} at ${targetName}`}
            aria-disabled={reason ? true : undefined}
            aria-describedby={reason ? reasonId : undefined}
            title={THROWABLE_NAMES[id]}
            className={`flex h-11 w-11 shrink-0 items-center justify-center bg-gray-800 border-2 border-gray-600 rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ffd700] ${
              reason ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:border-gray-400'
            }`}
            onClick={() => throwItem(id)}
          >
            <PixelArt grid={ITEM_ART[id]} size={ITEM_PX} />
          </button>
        ))}
      </div>
      {/* Always 18px, so a changing reason never moves a button. */}
      <p id={reasonId} className="mt-1 min-h-[18px] text-xs leading-[18px] text-gray-300">
        {reason}
      </p>
    </div>
  );
}
