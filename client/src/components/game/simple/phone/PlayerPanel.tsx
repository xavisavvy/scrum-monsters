import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Crown, Shield, UserMinus, type LucideIcon } from 'lucide-react';
import { isCoHost } from '@shared/permissions';
import { THROWABLE_IDS, THROWABLE_NAMES } from '@shared/throwableTypes';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useGameState } from '@/lib/stores/useGameState';
import { ignoreTapsBriefly } from '@/lib/utils/ignoreTaps';
import { usePlayerActions, type PlayerQuestion } from '../../usePlayerActions';
import { PixelArt } from '../table/PixelArt';
import { ITEM_ART } from '../table/throwArt';
import { useThrowItems } from '../table/useThrowItems';
import './phone-panels.css';

const ITEM_PX = 32;
const ROLE = { developers: 'Developer', qa: 'QA', spectators: 'Watching' } as const;

interface PlayerPanelProps {
  /** null = closed. The last player stays drawn while the sheet slides out. */
  playerId: string | null;
  onClose: () => void;
  /** Called right after onClose: the question has to outlive the panel. */
  onAsk: (player: { id: string; name: string }, question: PlayerQuestion) => void;
  onCloseAutoFocus?: (e: Event) => void;
}

function moveFocus(e: KeyboardEvent<HTMLDivElement>) {
  const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
  if (step === 0) return;
  e.preventDefault();
  const items = Array.from(e.currentTarget.querySelectorAll('button'));
  const from = items.indexOf(e.target as HTMLButtonElement);
  items[(from + step + items.length) % items.length]?.focus();
}

function ActionRow({ icon: Icon, label, disabled, onSelect }: {
  icon: LucideIcon;
  label: string;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      className="psp-action phone-row phone-focus phone-tap rounded text-gray-100 hover:bg-white/10"
      onClick={onSelect}
    >
      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">{label}</span>
    </button>
  );
}

/** Mounted only while the sheet is on screen, because useThrowItems reads the whole lobby. */
function PanelContent({ playerId, open, close, onAsk }: {
  playerId: string;
  open: boolean;
  close: () => void;
  onAsk: PlayerPanelProps['onAsk'];
}) {
  const player = useGameState((s) => s.currentLobby?.players.find((p) => p.id === playerId));
  const isHost = useGameState((s) => s.currentLobby?.hostId === playerId);
  const coHost = useGameState((s) => isCoHost(s.currentLobby, playerId));
  const actions = usePlayerActions(playerId);
  const items = useThrowItems(playerId, close);
  const reasonId = useId();

  // A closing sheet keeps its last content, so its buttons may be out of date.
  const openRef = useRef(open);
  openRef.current = open;
  const last = useRef<ReactNode>(null);
  if (!open || !player) return last.current;

  const whileOpen = (act: () => void) => () => {
    if (openRef.current) act();
  };
  const ask = (question: PlayerQuestion) =>
    whileOpen(() => {
      close();
      onAsk({ id: player.id, name: player.name }, question);
    });

  const role = [
    ROLE[player.team],
    isHost && 'host',
    coHost && 'co-host',
    actions.targetOffline && 'offline',
  ].filter(Boolean).join(', ');

  last.current = (
    <>
      <DialogHeader>
        <DialogTitle className="psp-title">{player.name}</DialogTitle>
      </DialogHeader>
      <DialogBody>
        <p className="psp-role">{role}</p>
        {actions.isSelf && <p className="psp-self">This is you</p>}
        {!actions.isSelf && player.team !== 'spectators' && items && (
          <>
            <div role="group" aria-label="Throw something" className="psp-items" onKeyDown={moveFocus}>
              {THROWABLE_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-label={`Throw ${THROWABLE_NAMES[id].toLowerCase()} at ${items.targetName}`}
                  aria-disabled={items.reason ? true : undefined}
                  aria-describedby={items.reason ? reasonId : undefined}
                  className="psp-item phone-focus phone-tap"
                  onClick={whileOpen(() => items.throwItem(id))}
                >
                  <PixelArt grid={ITEM_ART[id]} size={ITEM_PX} />
                </button>
              ))}
            </div>
            <p id={reasonId} className="psp-reason" data-testid="throw-reason">
              {items.reason}
            </p>
          </>
        )}
        {(actions.canManage || actions.canRemove) && (
          <div className="psp-actions">
            {actions.canManage && (
              <>
                <ActionRow
                  icon={Crown}
                  label="Make host"
                  disabled={actions.targetOffline}
                  onSelect={ask('transfer_host')}
                />
                {actions.targetIsCoHost ? (
                  <ActionRow
                    icon={Shield}
                    label="Remove co-host"
                    disabled={actions.targetOffline}
                    onSelect={ask('remove_co_host')}
                  />
                ) : (
                  <ActionRow
                    icon={Shield}
                    label="Make co-host"
                    disabled={actions.targetOffline}
                    onSelect={whileOpen(() => {
                      actions.send('add_co_host');
                      close();
                    })}
                  />
                )}
              </>
            )}
            {actions.canRemove && (
              <ActionRow icon={UserMinus} label="Remove from game" onSelect={ask('remove_player')} />
            )}
          </div>
        )}
      </DialogBody>
    </>
  );
  return last.current;
}

/**
 * Everything you can do with one player (D-03): throw something and, for those
 * allowed, the host's actions. It stays open through a reveal, so a host's
 * action is not cut short.
 */
export function PlayerPanel({ playerId, onClose, onAsk, onCloseAutoFocus }: PlayerPanelProps) {
  const lastId = useRef(playerId);
  if (playerId !== null) lastId.current = playerId;

  const gone = useGameState(
    (s) => playerId !== null && !s.currentLobby?.players.some((p) => p.id === playerId),
  );
  useEffect(() => {
    if (gone) onClose();
  }, [gone, onClose]);

  // The sheet lies over the host's row: a double tap would press what is under it.
  const close = () => {
    ignoreTapsBriefly();
    onClose();
  };

  return (
    <Dialog open={playerId !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent
        size="sm"
        aria-describedby={undefined}
        data-testid="player-panel"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        {lastId.current !== null && (
          <PanelContent
            playerId={lastId.current}
            open={playerId !== null && !gone}
            close={close}
            onAsk={onAsk}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
