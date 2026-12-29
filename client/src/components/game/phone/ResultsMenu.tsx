import { useState, type Ref } from 'react';
import { Flag } from 'lucide-react';
import { useGameState } from '@/lib/stores/useGameState';
import { GameMenu, MenuButton, MenuDivider, MenuRow, MusicStatusRow, SettingsRow, SoundRow } from './GameMenu';

/** The menu of the phone result screens: sound, settings, music status and, at most, one red row. */
export function ResultsMenu({
  buttonRef,
  danger,
}: {
  buttonRef?: Ref<HTMLButtonElement>;
  /** Ends the game. `onSelect` runs once the menu has closed. */
  danger?: { label: 'Abandon Quest' | 'End Session'; onSelect: () => void };
}) {
  const [open, setOpen] = useState(false);
  const phase = useGameState((s) => s.currentLobby?.gamePhase);
  return (
    <>
      <MenuButton ref={buttonRef} aria-expanded={open} onClick={() => setOpen(true)} />
      <GameMenu open={open} onOpenChange={setOpen} closeKey={phase}>
        <SoundRow />
        <SettingsRow />
        <MusicStatusRow />
        {danger && (
          <>
            <MenuDivider />
            <MenuRow icon={Flag} label={danger.label} tone="danger" closeFirst onSelect={danger.onSelect} />
          </>
        )}
      </GameMenu>
    </>
  );
}
