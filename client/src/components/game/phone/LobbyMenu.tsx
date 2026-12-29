import { useState } from 'react';
import { SlidersHorizontal, UserRound } from 'lucide-react';
import { useCanPerform } from '@/lib/permissions';
import { GameMenu, MenuButton, MenuRow, MusicStatusRow, SettingsRow, SoundRow } from './GameMenu';

/** The phone lobby's menu: character, lobby settings, sound, settings and music status. */
export function LobbyMenu({
  onLobbySettings,
  onChangeCharacter,
  closeKey,
}: {
  onLobbySettings: () => void;
  onChangeCharacter?: () => void;
  /** The game phase: the menu closes when it changes. */
  closeKey?: string;
}) {
  const canEditSettings = useCanPerform('lobby_settings');
  const [open, setOpen] = useState(false);

  return (
    <>
      <MenuButton aria-expanded={open} onClick={() => setOpen(true)} />
      <GameMenu open={open} onOpenChange={setOpen} closeKey={closeKey}>
        {onChangeCharacter && (
          <MenuRow icon={UserRound} label="Change character" closeFirst onSelect={onChangeCharacter} />
        )}
        {canEditSettings && (
          <MenuRow icon={SlidersHorizontal} label="Lobby settings" closeFirst onSelect={onLobbySettings} />
        )}
        <SoundRow />
        <SettingsRow />
        <MusicStatusRow />
      </GameMenu>
    </>
  );
}
