import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from 'react';
import { toast } from 'sonner';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useCanPerform } from '@/lib/permissions';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { ignoreTapsBriefly } from '@/lib/utils/ignoreTaps';
import { canRemovePlayer, isCoHost, removalAllowedNow } from '@shared/permissions';
import type { Player } from '@shared/gameEvents';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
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

type Confirm = 'transfer_host' | 'remove_co_host' | 'remove_player' | null;

interface PlayerActionsMenuProps {
  player: Pick<Player, 'id' | 'name'>;
  className?: string;
  /** Told when the remove question opens and closes, so a caller can keep the row. */
  onRemoveConfirmChange?: (open: boolean) => void;
}

/**
 * Focus the nearest list that held the menu and is still on the page, but only
 * if focus has nowhere else to be.
 */
function focusList(lists: HTMLElement[]) {
  const active = document.activeElement;
  if (active && active !== document.body && active.isConnected) return;
  lists.find((list) => list.isConnected)?.focus({ preventScroll: true });
}

/**
 * The menu's root element. When the menu goes away while its button, menu or
 * dialog has focus, focus moves to the list instead of dropping to the body.
 * This is its own component because React cleans up a parent before its
 * children, while the portals are still on the page.
 */
function MenuRoot({
  portals,
  listsRef,
  onEvent,
  children,
}: {
  portals: RefObject<HTMLElement | null>[];
  listsRef: MutableRefObject<HTMLElement[]>;
  onEvent: (e: SyntheticEvent) => void;
  children: ReactNode;
}) {
  const rootRef = useRef<HTMLSpanElement>(null);
  const hadFocus = useRef(false);
  const portalsRef = useRef(portals);
  portalsRef.current = portals;

  useLayoutEffect(() => {
    const root = rootRef.current;
    const lists: HTMLElement[] = [];
    for (let el = root?.parentElement; el; el = el.parentElement) {
      if (el.hasAttribute('data-player-list')) lists.push(el);
    }
    listsRef.current = lists;
    return () => {
      const active = document.activeElement;
      hadFocus.current = [rootRef, ...portalsRef.current].some((r) => !!r.current?.contains(active));
    };
  }, [listsRef]);

  useEffect(
    () => () => {
      if (!hadFocus.current) return;
      const lists = listsRef.current;
      // Radix moves focus in a timeout of its own, queued by a child's cleanup
      // after this one. The second timeout runs after it.
      setTimeout(() => setTimeout(() => focusList(lists), 0), 0);
    },
    [listsRef],
  );

  return (
    <span ref={rootRef} className="contents" onClick={onEvent} onPointerDown={onEvent}>
      {children}
    </span>
  );
}

/**
 * Menu on another player: the host hands off the role or manages co-hosts
 * (D-15), and the host or a co-host removes an offline player (Phase 64).
 * No optimistic UI.
 */
export function PlayerActionsMenu({ player, className, onRemoveConfirmChange }: PlayerActionsMenuProps) {
  const canManage = useCanPerform('manage_co_hosts');
  const viewerId = useGameState((s) => s.currentPlayer?.id);
  const targetIsCoHost = useGameState((s) => isCoHost(s.currentLobby, player.id));
  const targetOffline = useGameState((s) => !!s.currentLobby?.offlinePlayerIds?.includes(player.id));
  // Only for display: the server checks the same rules again.
  const canRemove = useGameState(
    (s) =>
      !!s.currentLobby?.offlinePlayerIds?.includes(player.id) &&
      removalAllowedNow(s.currentLobby) &&
      canRemovePlayer(s.currentLobby, s.currentPlayer?.id, player.id),
  );
  const backOnline = useGameState(
    (s) =>
      !!s.currentLobby?.players.some((p) => p.id === player.id) &&
      !s.currentLobby.offlinePlayerIds?.includes(player.id),
  );
  const { emit } = useWebSocket();
  const [confirm, setConfirm] = useState<Confirm>(null);
  // The dialog still renders while it fades out, so it keeps the last question.
  const lastConfirm = useRef<NonNullable<Confirm>>('remove_co_host');
  if (confirm) lastConfirm.current = confirm;
  const shown = confirm ?? lastConfirm.current;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const listsRef = useRef<HTMLElement[]>([]);
  const isMobile = useIsMobile();
  const removeOpen = confirm === 'remove_player';

  // The question no longer applies. Say why only if the player came back.
  useEffect(() => {
    if (!removeOpen || canRemove) return;
    setConfirm(null);
    if (backOnline) {
      // Same id as the server's refusal, so it shows once.
      toast.info(`${player.name} is back online.`, { id: 'game-error-target_online' });
    }
  }, [removeOpen, canRemove, backOnline, player.name]);

  const notifyRef = useRef(onRemoveConfirmChange);
  notifyRef.current = onRemoveConfirmChange;
  useEffect(() => {
    if (!removeOpen) return;
    notifyRef.current?.(true);
    return () => notifyRef.current?.(false);
  }, [removeOpen]);

  // An open remove question keeps the menu mounted until the effect closes it.
  if (!viewerId || player.id === viewerId || !(canManage || canRemove || removeOpen)) return null;

  const send = (event: 'transfer_host' | 'add_co_host' | 'remove_co_host' | 'remove_player') =>
    emit(event, { targetPlayerId: player.id });

  // On a phone these buttons lie over the host's Reveal cards and End session.
  const guardDoubleTap = () => {
    if (isMobile) ignoreTapsBriefly();
  };

  const isHostConfirm = shown === 'transfer_host';

  // The menu and its confirm dialog render in portals, but React still bubbles
  // their events to this component's parents. On a lobby chip that parent
  // changes the viewer's team, so picking an item moved the host. Stop every
  // click and pointerdown from the trigger, the menu and the dialog here.
  const stop = (e: SyntheticEvent) => e.stopPropagation();

  const copy = {
    transfer_host: {
      title: `Make ${player.name} the host?`,
      body: `${player.name} becomes the host and you become a regular player. Only the host can hand off the role or manage co-hosts.`,
      action: 'Make host',
    },
    remove_co_host: {
      title: `Remove ${player.name} as co-host?`,
      body: 'They will lose the host controls they were given. They stay in the game.',
      action: 'Remove co-host',
    },
    remove_player: {
      title: `Remove ${player.name}?`,
      body: 'They can rejoin with the invite link or code. Their votes and any co-host role are not kept.',
      action: 'Remove player',
    },
  }[shown];

  return (
    <MenuRoot portals={[menuRef, dialogRef]} listsRef={listsRef} onEvent={stop}>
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
        <DropdownMenuContent
          ref={menuRef}
          align="end"
          className="z-[110] bg-[#16213e] border-2 border-gray-600 text-white"
        >
          {targetOffline && (
            <div className="px-2 py-1 text-xs text-gray-400">Offline</div>
          )}
          {canManage && (
            <>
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
            </>
          )}
          {canRemove && (
            <>
              {canManage && <DropdownMenuSeparator className="bg-gray-600" />}
              <DropdownMenuItem className="min-h-[44px]" onSelect={() => setConfirm('remove_player')}>
                Remove from game
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent
          ref={dialogRef}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (triggerRef.current?.isConnected) triggerRef.current.focus();
            else focusList(listsRef.current);
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle className="break-words">{copy.title}</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogBody>
            <AlertDialogDescription>{copy.body}</AlertDialogDescription>
          </AlertDialogBody>
          <AlertDialogFooter>
            <AlertDialogCancel asChild>
              <RetroButton variant="secondary" className="min-h-[44px]" onClick={guardDoubleTap}>Cancel</RetroButton>
            </AlertDialogCancel>
            <RetroButton
              // Red is kept for ending the game on phones (D-22).
              variant={isHostConfirm ? 'primary' : isMobile ? 'secondary' : 'accent'}
              className="min-h-[44px]"
              onClick={() => {
                guardDoubleTap();
                if (confirm) send(confirm);
                setConfirm(null);
              }}
            >
              {copy.action}
            </RetroButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MenuRoot>
  );
}
