import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { useCanPerform } from '@/lib/permissions';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { ignoreTapsBriefly } from '@/lib/utils/ignoreTaps';
import { AbandonQuestModal } from '../../AbandonQuestModal';
import { END_SESSION_MODAL } from '../../gameModeCopy';
import { GameMenu, HelpRows, MenuButton, MenuDivider, MenuRow, SettingsRow, SoundRow } from '../../phone/GameMenu';
import { PixelArt } from '../table/PixelArt';
import { ITEM_ART } from '../table/throwArt';
import { useThrowSwitch } from '../useThrowSwitch';

const ROUND_PHASES = new Set(['battle', 'scoring', 'reveal', 'discussion']);

/** Switches in place, so the menu stays open. MenuRow only knows aria-pressed. */
function ThrowingRow() {
  const { canEdit, on, toggle } = useThrowSwitch();
  if (!canEdit) return null;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={toggle}
      className="phone-row phone-focus phone-tap rounded text-gray-100 hover:bg-white/10"
    >
      <span className="shrink-0">
        <PixelArt grid={ITEM_ART.tomato} size={20} />
      </span>
      <span className="min-w-0 flex-1">Throwing</span>
      {/* aria-checked says it already. */}
      <span className="shrink-0" aria-hidden="true">{on ? 'On' : 'Off'}</span>
    </button>
  );
}

/**
 * The menu button and the menu of the phone's Simple screen. The MenuButton
 * must stay a top level element here (no wrapper): the screen's grid places it.
 * The question opens once the menu has given focus back to the button, so
 * closing the question returns it there.
 */
export function SimpleMenu() {
  const gamePhase = useGameState((s) => s.currentLobby?.gamePhase);
  const canEndGame = useCanPerform('end_game');
  const emit = useWebSocket((s) => s.emit);
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);

  // Reveal Cards may lie under what closes, and a reveal cannot be undone.
  const onOpenChange = (next: boolean) => {
    if (!next) ignoreTapsBriefly();
    setOpen(next);
  };
  const closeQuestion = () => {
    ignoreTapsBriefly();
    setAsking(false);
  };

  return (
    <>
      <MenuButton aria-expanded={open} onClick={() => setOpen(true)} />
      <GameMenu open={open} onOpenChange={onOpenChange} closeKey={gamePhase}>
        <ThrowingRow />
        <SoundRow />
        <SettingsRow />
        <HelpRows />
        {canEndGame && ROUND_PHASES.has(gamePhase ?? '') && (
          <>
            <MenuDivider />
            <MenuRow icon={LogOut} label="End Session" tone="danger" closeFirst onSelect={() => setAsking(true)} />
          </>
        )}
      </GameMenu>
      <AbandonQuestModal
        isOpen={asking}
        onClose={closeQuestion}
        onConfirm={() => emit('abandon_quest')}
        {...END_SESSION_MODAL}
      />
    </>
  );
}
