import { useRef, useState, type SyntheticEvent } from 'react';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useCanPerform } from '@/lib/permissions';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { isCoHost } from '@shared/permissions';
import type { Player } from '@shared/gameEvents';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogBody,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { RetroButton } from '@/components/ui/retro-button';

type Confirm = 'transfer_host' | 'remove_co_host' | null;

interface PlayerActionsMenuProps {
  player: Pick<Player, 'id' | 'name'>;
  className?: string;
}

/** Host-only menu for handing off host or managing co-hosts (D-15). No optimistic UI. */
export function PlayerActionsMenu({ player, className }: PlayerActionsMenuProps) {
  const canManage = useCanPerform('manage_co_hosts');
  const viewerId = useGameState((s) => s.currentPlayer?.id);
  const targetIsCoHost = useGameState((s) => isCoHost(s.currentLobby, player.id));
  const targetOffline = useGameState((s) => !!s.currentLobby?.offlinePlayerIds?.includes(player.id));
  const { emit } = useWebSocket();
  const [confirm, setConfirm] = useState<Confirm>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const isMobile = useIsMobile();

  if (!canManage || !viewerId || player.id === viewerId) return null;

  const send = (event: 'transfer_host' | 'add_co_host' | 'remove_co_host') =>
    emit(event, { targetPlayerId: player.id });

  const isHostConfirm = confirm === 'transfer_host';

  // The menu and its confirm dialog render in portals, but React still bubbles
  // their events to this component's parents. On a lobby chip that parent
  // changes the viewer's team, so picking an item moved the host. Stop every
  // click and pointerdown from the trigger, the menu and the dialog here.
  const stop = (e: SyntheticEvent) => e.stopPropagation();

  return (
    <span className="contents" onClick={stop} onPointerDown={stop}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            ref={triggerRef}
            type="button"
            aria-label={`Player actions for ${player.name}`}
            className={`min-h-[44px] min-w-[44px] text-xs bg-transparent hover:bg-gray-600 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#16213e] ${className ?? ''}`}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
          >
            ⋯
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="z-[110] bg-[#16213e] border-2 border-gray-600 text-white">
          {targetOffline && (
            <div className="px-2 py-1 text-xs text-gray-400">Offline</div>
          )}
          <DropdownMenuItem
            disabled={targetOffline}
            className="min-h-[44px]"
            onSelect={() => setConfirm('transfer_host')}
          >
            Make host
          </DropdownMenuItem>
          {targetIsCoHost ? (
            <DropdownMenuItem
              disabled={targetOffline}
              className="min-h-[44px]"
              onSelect={() => setConfirm('remove_co_host')}
            >
              Remove co-host
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              disabled={targetOffline}
              className="min-h-[44px]"
              onSelect={() => send('add_co_host')}
            >
              Make co-host
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            triggerRef.current?.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle className="break-words">
              {isHostConfirm ? `Make ${player.name} the host?` : `Remove ${player.name} as co-host?`}
            </AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogBody>
            <AlertDialogDescription>
              {isHostConfirm
                ? `${player.name} becomes the host and you become a regular player. Only the host can hand off the role or manage co-hosts.`
                : 'They will lose the host controls they were given. They stay in the game.'}
            </AlertDialogDescription>
          </AlertDialogBody>
          <AlertDialogFooter>
            <AlertDialogCancel asChild>
              <RetroButton variant="secondary" className="min-h-[44px]">Cancel</RetroButton>
            </AlertDialogCancel>
            <RetroButton
              // Red is kept for ending the game on phones (D-22).
              variant={isHostConfirm ? 'primary' : isMobile ? 'secondary' : 'accent'}
              className="min-h-[44px]"
              onClick={() => {
                send(isHostConfirm ? 'transfer_host' : 'remove_co_host');
                setConfirm(null);
              }}
            >
              {isHostConfirm ? 'Make host' : 'Remove co-host'}
            </RetroButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </span>
  );
}
