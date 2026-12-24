import type { ReactNode } from 'react';
import { RoleBadge } from '@/components/game/RoleBadge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

interface PlayerNameplateProps {
  playerId: string;
  name: string;
  isOffline: boolean;
  maxWidthClass: string;
  /** Controlled open state, so the seat's avatar can open the same popover. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Shown under the full name, such as another player's throw picker. */
  actions?: ReactNode;
}

/**
 * One-line nameplate: role badge plus a truncated name. The full name is in
 * the title (desktop hover) and in a popover that a tap or click opens, since
 * touch screens never show a title.
 */
export function PlayerNameplate({
  playerId,
  name,
  isOffline,
  maxWidthClass,
  open,
  onOpenChange,
  actions,
}: PlayerNameplateProps) {
  const fullName = isOffline ? `${name} (offline)` : name;
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={actions ? `${fullName}. Show name and throw` : `Show full name: ${fullName}`}
          data-testid="seat-nameplate"
          className={`flex items-center justify-center gap-0.5 text-xs leading-tight bg-gray-800/80 border border-gray-600 rounded px-1 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400 ${maxWidthClass}`}
        >
          <RoleBadge playerId={playerId} compact />
          <span className="text-xs truncate" title={fullName}>
            {name}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        sideOffset={6}
        collisionPadding={actions ? 8 : undefined}
        aria-label={actions ? `Throw at ${name}` : undefined}
        onOpenAutoFocus={
          actions
            ? (e) => {
                const first = (e.currentTarget as HTMLElement | null)?.querySelector('button');
                if (!first) return;
                e.preventDefault();
                // preventScroll: opening the popover must never move the page.
                first.focus({ preventScroll: true });
              }
            : undefined
        }
        className={`${
          actions ? 'w-[220px] p-2' : 'w-auto max-w-[min(80vw,320px)] px-2 py-1'
        } text-xs break-words bg-gray-900/95 border-amber-500/40 text-white z-[200]`}
      >
        <div data-testid="seat-fullname" className={actions ? 'mb-2 font-bold' : undefined}>
          {fullName}
        </div>
        {actions}
      </PopoverContent>
    </Popover>
  );
}
