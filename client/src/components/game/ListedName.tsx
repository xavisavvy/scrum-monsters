import { useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { PlayerChipName } from './PlayerChipName';
import { useHold } from './phone/useHold';

/** True while the name inside `ref` does not fit and ends in an ellipsis. */
function useIsCut(name: string) {
  const ref = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const text = ref.current?.querySelector('.truncate');
    if (!text) return;
    let gone = false;
    const measure = () => {
      if (!gone) setCut(text.scrollWidth > text.clientWidth);
    };
    measure();
    // The pixel font is wider than the one shown until it has loaded.
    void document.fonts?.ready.then(measure);
    const watcher = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    watcher?.observe(text);
    return () => {
      gone = true;
      watcher?.disconnect();
    };
  }, [name]);
  return [ref, cut] as const;
}

/**
 * A player's name on one line in a list. A name too long for its place ends in
 * an ellipsis, and a tap, a long press or the keyboard shows all of it; so does
 * pointing at it. A name that fits is plain text. `className` sets the maximum
 * width, as in PlayerChipName. `offline` says that OfflineLabel follows below.
 */
export function ListedName({ name, className, offline = false }: { name: string; className?: string; offline?: boolean }) {
  const [ref, cut] = useIsCut(name);
  const [open, setOpen] = useState(false);
  // A held name stays open: the finger covers it until it lets go.
  const press = useHold(held => held && setOpen(true), () => setOpen(o => !o));

  const button = cut && {
    role: 'button',
    tabIndex: 0,
    title: name,
    'aria-label': `Show full name: ${name}`,
    'aria-expanded': open,
    ...press,
    // In the lobby a click on the row around the name joins that team.
    onClick: (e: MouseEvent) => {
      e.stopPropagation();
      press.onClick(e);
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      setOpen(o => !o);
    },
  };

  return (
    <Popover open={open && cut} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <span
          ref={ref}
          data-testid="listed-name"
          className={`flex min-w-0 max-w-full flex-col ${
            cut
              ? // 44px to tap in the space of the text: the margins take back what the
                // height adds. On an offline row it covers the Offline line as well.
                `relative h-11 cursor-pointer select-none rounded [-webkit-touch-callout:none] focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  offline ? '-mb-[22px] -mt-1.5 pt-1.5' : '-my-3.5 justify-center'
                }`
              : ''
          }`}
          {...button}
        >
          <PlayerChipName name={name} className={className} />
        </span>
      </PopoverAnchor>
      <PopoverContent
        side="top"
        sideOffset={6}
        collisionPadding={8}
        onOpenAutoFocus={e => e.preventDefault()}
        // The name closes it itself; closing here too would open it again.
        onInteractOutside={e => {
          if (ref.current?.contains(e.target as Node)) e.preventDefault();
        }}
        onClick={e => e.stopPropagation()}
        className="z-[200] w-auto max-w-[min(80vw,320px)] break-words border-amber-500/40 bg-gray-900/95 px-2 py-1 text-xs text-white"
      >
        <span data-testid="listed-name-full">{name}</span>
      </PopoverContent>
    </Popover>
  );
}
