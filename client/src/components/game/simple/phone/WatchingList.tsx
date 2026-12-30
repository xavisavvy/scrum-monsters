import type { Player } from '@shared/gameEvents';
import { useGameState } from '@/lib/stores/useGameState';
import { ignoreTapsBriefly } from '@/lib/utils/ignoreTaps';
import { usePlayerActions } from '../../usePlayerActions';
import { PlayerListSheet, PlayerRow } from './PlayerRow';

interface WatchingListProps {
  open: boolean;
  onClose: () => void;
  onPick: (playerId: string) => void;
  onCloseAutoFocus?: (e: Event) => void;
}

/** A button only where the viewer can do something with this person. */
function WatcherRow({ player, onPick }: { player: Player; onPick: (playerId: string) => void }) {
  const { canManage, canRemove, targetOffline, isSelf } = usePlayerActions(player.id);
  return (
    <PlayerRow
      player={player}
      isSelf={isSelf}
      isOffline={targetOffline}
      state={targetOffline ? 'Offline' : undefined}
      onClick={canManage || canRemove ? () => onPick(player.id) : undefined}
    />
  );
}

/** Everyone who watches (D-02). */
export function WatchingList({ open, onClose, onPick, onCloseAutoFocus }: WatchingListProps) {
  const players = useGameState((s) => (open ? s.currentLobby?.players : undefined));
  const watchers = (players ?? []).filter((p) => p.team === 'spectators');

  return (
    <PlayerListSheet
      open={open}
      empty={watchers.length === 0}
      title={`${watchers.length} watching`}
      testId="watching-list"
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      <ul>
        {watchers.map((p) => (
          <li key={p.id}>
            <WatcherRow
              player={p}
              onPick={(id) => {
                ignoreTapsBriefly();
                onClose();
                onPick(id);
              }}
            />
          </li>
        ))}
      </ul>
    </PlayerListSheet>
  );
}
