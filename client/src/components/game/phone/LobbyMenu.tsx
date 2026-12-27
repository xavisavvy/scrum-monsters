import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { useCanPerform } from '@/lib/permissions';
import { GameMenu, MenuButton, MenuRow, MusicStatusRow, SettingsRow, SoundRow } from './GameMenu';

/** The phone lobby's menu: lobby settings, sound, settings and music status. */
export function LobbyMenu({
  onLobbySettings,
  closeKey,
}: {
  onLobbySettings: () => void;
  /** The game phase: the menu closes when it changes. */
  closeKey?: string;
}) {
  const canEditSettings = useCanPerform('lobby_settings');
  const [open, setOpen] = useState(false);

  return (
    <>
      <MenuButton aria-expanded={open} onClick={() => setOpen(true)} />
      <GameMenu open={open} onOpenChange={setOpen} closeKey={closeKey}>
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
