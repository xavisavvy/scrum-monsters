import { useRef, useState, type MouseEvent } from 'react';
import { HealthBar } from '@/components/ui/HealthBar';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { getAvatarImage } from '@/lib/avatarImages';
import { AVATAR_CLASSES } from '@/lib/gameTypes';
import { PHONE_PILL_PADDING, usePillBar } from '@/lib/hooks/usePillBar';
import { useIsCoHost } from '@/lib/permissions';
import { useGameState } from '@/lib/stores/useGameState';
import { XPBar } from '../XPBar';
import './phone-bar.css';

const TEAM_NAMES = { developers: 'Developers', qa: 'QA Engineers', spectators: 'Spectators' } as const;

/**
 * The bottom bar: portrait, your health and tickets done in one line, with the
 * rest a tap away. Its box is 48px plus var(--safe-bottom) and reaches both
 * screen edges, so it pads itself; the marked box stays inside the safe areas.
 */
export function PhoneBar() {
  // Narrow selectors: the bar must not render on boss HP or animation updates.
  const player = useGameState(s => s.currentPlayer);
  const hp = useGameState(s => s.currentLobby?.playerCombatStates?.[s.currentPlayer?.id ?? '']?.hp ?? 100);
  const maxHp = useGameState(s => s.currentLobby?.playerCombatStates?.[s.currentPlayer?.id ?? '']?.maxHp ?? 100);
  const done = useGameState(s => s.currentLobby?.completedTickets?.length ?? 0);
  const total = useGameState(s => s.currentLobby?.tickets?.length ?? 0);
  const host = useGameState(s => !!s.currentPlayer && s.currentLobby?.hostId === s.currentPlayer.id);
  const coHost = useIsCoHost();
  const [open, setOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  usePillBar(barRef, !!player);

  if (!player) return null;

  const image = getAvatarImage(player.avatar);
  const className = AVATAR_CLASSES[player.avatar]?.name ?? player.avatar;
  const toggle = (event: MouseEvent<HTMLButtonElement>) => {
    opener.current = event.currentTarget;
    // iOS does not focus a tapped button; focus returns to it on close.
    event.currentTarget.focus({ preventScroll: true });
    setOpen(value => !value);
  };

  return (
    <div
      ref={barRef}
      className="phone-bar pb-hud"
      data-hint-target="player-hud"
      style={{ ...PHONE_PILL_PADDING, paddingLeft: 'max(8px, var(--safe-left, 0px))' }}
    >
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverAnchor asChild>
          <div ref={rowRef} className="pb-hud-row" data-testid="phone-bar">
            <button
              type="button"
              className="pb-hud-portrait phone-focus phone-tap"
              data-hint-target="player-info"
              aria-label={`Your hero: ${player.name}, ${className}. Show details`}
              aria-haspopup="dialog"
              aria-expanded={open}
              onClick={toggle}
            >
              {image ? (
                <img src={image} alt="" className="pb-hud-image" />
              ) : (
                <span
                  className="pb-hud-image"
                  style={{ backgroundColor: AVATAR_CLASSES[player.avatar]?.color ?? '#666' }}
                  aria-hidden="true"
                >
                  {player.avatar.charAt(0).toUpperCase()}
                </span>
              )}
            </button>
            <button
              type="button"
              className="pb-hud-hp phone-focus phone-tap"
              aria-label={`Your HP ${hp} of ${maxHp}`}
              aria-haspopup="dialog"
              aria-expanded={open}
              onClick={toggle}
            >
              <HealthBar value={hp} max={maxHp} size="sm" label="Your HP" />
            </button>
            <span className="pb-hud-tickets" role="img" aria-label={`${done} of ${total} tickets done`}>
              {done}/{total}
            </span>
          </div>
        </PopoverAnchor>
        <PopoverContent
          side="top"
          align="start"
          aria-label="Your hero"
          data-over-boss=""
          className="phone-hero-details border-2 border-[#333366] bg-[#16213e] text-gray-100"
          // A press on the bar's own buttons is theirs: they open and close it.
          onInteractOutside={event => {
            if (rowRef.current?.contains(event.target as Node)) event.preventDefault();
          }}
          onCloseAutoFocus={event => {
            event.preventDefault();
            opener.current?.focus({ preventScroll: true });
          }}
        >
          <p className="pb-hud-name">{player.name}</p>
          <p className="pb-hud-line">{className}</p>
          <p className="pb-hud-line">{TEAM_NAMES[player.team]}</p>
          {(host || coHost) && <p className="pb-hud-line pb-hud-role">{host ? 'Host' : 'Co-host'}</p>}
          <XPBar />
        </PopoverContent>
      </Popover>
    </div>
  );
}
