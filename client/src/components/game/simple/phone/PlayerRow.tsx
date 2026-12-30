import { useEffect, useRef, type ReactNode } from 'react';
import type { GamePhase, Player } from '@shared/gameEvents';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useGameState } from '@/lib/stores/useGameState';
import { ignoreTapsBriefly } from '@/lib/utils/ignoreTaps';
import { SeatAvatar } from '../table/SeatAvatar';
import './phone-panels.css';

const HERO_PX = 32;

interface PlayerRowProps {
  player: Pick<Player, 'name' | 'avatar' | 'avatarClass'>;
  isSelf: boolean;
  isOffline: boolean;
  /** At the right end. */
  state?: ReactNode;
  /** For the screen reader, where the state is not plain text. */
  stateLabel?: string;
  /** Without it the row is plain text. */
  onClick?: () => void;
}

/** One person in the players list or the watching list: hero, whole name, state. */
export function PlayerRow({ player, isSelf, isOffline, state, stateLabel, onClick }: PlayerRowProps) {
  const content = (
    <>
      <span className="shrink-0" aria-hidden="true">
        <SeatAvatar
          avatarClass={player.avatarClass ?? player.avatar}
          px={HERO_PX}
          bobPaused
          dimmed={isOffline}
        />
      </span>
      <span className={`psp-name ${isOffline ? 'psp-name-offline' : isSelf ? 'psp-name-self' : ''}`}>
        {player.name}
      </span>
      {state !== undefined && <span className="psp-state">{state}</span>}
    </>
  );
  if (!onClick) {
    return <div className="psp-row" data-testid="player-row">{content}</div>;
  }
  const label = stateLabel ?? (typeof state === 'string' ? state : undefined);
  return (
    <button
      type="button"
      className="psp-row phone-focus phone-tap rounded hover:bg-white/10"
      data-testid="player-row"
      aria-label={label ? `${player.name}, ${label}` : player.name}
      onClick={onClick}
    >
      {content}
    </button>
  );
}

interface PlayerListSheetProps {
  open: boolean;
  /** Nobody left to list: the sheet closes. */
  empty: boolean;
  title: string;
  testId: string;
  onClose: () => void;
  onOpenAutoFocus?: (e: Event) => void;
  onCloseAutoFocus?: (e: Event) => void;
  children: ReactNode;
}

/** The sheet around both lists. It closes when the phase changes or nobody is left. */
export function PlayerListSheet({
  open,
  empty,
  title,
  testId,
  onClose,
  onOpenAutoFocus,
  onCloseAutoFocus,
  children,
}: PlayerListSheetProps) {
  const phase = useGameState((s) => s.currentLobby?.gamePhase);
  const openedIn = useRef<GamePhase | undefined>(phase);
  if (!open) openedIn.current = phase;
  const outdated = open && (empty || phase !== openedIn.current);
  useEffect(() => {
    if (outdated) onClose();
  }, [outdated, onClose]);

  // A closing sheet keeps its last content: after a reveal it must not show
  // the votes before the cards flip.
  const last = useRef<{ title: string; children: ReactNode }>({ title, children });
  if (open && !outdated) last.current = { title, children };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        ignoreTapsBriefly();
        onClose();
      }}
    >
      <DialogContent
        size="sm"
        aria-describedby={undefined}
        data-testid={testId}
        onOpenAutoFocus={onOpenAutoFocus}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DialogHeader>
          <DialogTitle className="psp-title">{last.current.title}</DialogTitle>
        </DialogHeader>
        <DialogBody>{last.current.children}</DialogBody>
      </DialogContent>
    </Dialog>
  );
}
