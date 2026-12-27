import { useState } from 'react';
import { Clock, LogOut, MessageCircle, Trophy } from 'lucide-react';
import { useVotingTimeLeft, formatTimeLeft } from '@/lib/hooks/useVotingTimeLeft';
import { useCanPerform } from '@/lib/permissions';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { AbandonQuestModal } from '../AbandonQuestModal';
import { EmoteModal } from '../EmoteModal';
import { TeamCompetitionModal } from '../TeamCompetitionModal';
import { GameMenu, HelpRows, MenuButton, MenuDivider, MenuRow, SettingsRow, SoundRow } from './GameMenu';
import { usePhoneArena } from './phoneArena';

// As PlayerHUD: Abandon Quest only while a battle is in progress.
const ABANDON_PHASES = new Set(['battle', 'scoring', 'reveal', 'discussion']);

/** Its own component, so the countdown renders nothing else each second. */
function VotingTimeRow() {
  const left = useVotingTimeLeft();
  if (left === null) return null;
  return (
    <p className="phone-row text-gray-100">
      <Clock className="h-5 w-5 shrink-0" aria-hidden="true" />
      Voting time left {formatTimeLeft(left)}
    </p>
  );
}

/**
 * The menu button and the menu of the phone battle. The MenuButton must stay a
 * top level element here (no wrapper): PhoneBattle places it in the grid by its
 * data-testid "menu-button". Each dialog opens once the menu has given focus
 * back to the button, so closing the dialog returns it there.
 */
export function BattleMenu() {
  const gamePhase = useGameState(s => s.currentLobby?.gamePhase);
  const hasTeamCompetition = useGameState(s => !!s.currentLobby?.teamCompetition);
  const canEndGame = useCanPerform('end_game');
  const emit = useWebSocket(s => s.emit);
  const arena = usePhoneArena();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<'emote' | 'team' | 'abandon' | null>(null);
  const closeDialog = () => setDialog(null);

  return (
    <>
      <MenuButton aria-expanded={open} onClick={() => setOpen(true)} />
      <GameMenu open={open} onOpenChange={setOpen} closeKey={gamePhase}>
        <VotingTimeRow />
        {gamePhase === 'battle' && (
          <MenuRow icon={MessageCircle} label="Emote" closeFirst onSelect={() => setDialog('emote')} />
        )}
        {hasTeamCompetition && (
          <MenuRow icon={Trophy} label="Team Stats" closeFirst onSelect={() => setDialog('team')} />
        )}
        <SoundRow />
        <SettingsRow />
        <HelpRows />
        {canEndGame && ABANDON_PHASES.has(gamePhase ?? '') && (
          <>
            <MenuDivider />
            <MenuRow icon={LogOut} label="Abandon Quest" tone="danger" closeFirst onSelect={() => setDialog('abandon')} />
          </>
        )}
      </GameMenu>
      <EmoteModal
        isOpen={dialog === 'emote' && gamePhase === 'battle'}
        onClose={closeDialog}
        onSubmit={message => arena.sendEmote.current(message)}
      />
      <TeamCompetitionModal isOpen={dialog === 'team'} onClose={closeDialog} />
      <AbandonQuestModal
        isOpen={dialog === 'abandon'}
        onClose={closeDialog}
        onConfirm={() => emit('abandon_quest')}
      />
    </>
  );
}
