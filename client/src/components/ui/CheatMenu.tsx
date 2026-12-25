import React from 'react';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { RetroButton } from './retro-button';
import { useAudio } from '@/lib/stores/useAudio';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';

interface CheatMenuProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Outer gate: reads only `isOpen`, so while the menu is closed it subscribes to
 * no store at all and never re-renders on game events (perf trace F1).
 */
export function CheatMenu({ isOpen, onClose }: CheatMenuProps) {
  if (!isOpen) return null;
  return <CheatMenuBody onClose={onClose} />;
}

function CheatMenuBody({ onClose }: { onClose: () => void }) {
  const playButtonSelect = useAudio(s => s.playButtonSelect);
  // Lobby, player and the setters are read at click time, so the body needs no
  // store subscription of its own.
  const setError = (message: string | null) => useGameState.getState().setError(message);

  const handleCheatAction = (cheatName: string, action: () => void) => {
    playButtonSelect();
    action();
    const { currentLobby, currentPlayer } = useGameState.getState();
    const { emit } = useWebSocket.getState();
    
    // Tattle-tell emote when using cheat (if in lobby or battle)
    if (currentLobby && currentPlayer && (currentLobby.gamePhase === 'lobby' || currentLobby.gamePhase === 'battle')) {
      const tattleMessages: Record<string, string> = {
        'Add Fake Player': '🚨 Hey everyone! I just tried to add fake players! 🤡',
        'Unlimited Votes': '📢 Look at me! I\'m trying to get unlimited votes! 🗳️',
        'Skip to Victory': '🎺 Everyone! I\'m attempting to skip to victory! 🏆', 
        'Reveal All Cards': '👀 PSA: I just tried to reveal all the cards! 🃏',
        'Auto-Win Tickets': '📣 Attention! I\'m trying to auto-win tickets! 🎫'
      };
      
      const emoteMessage = tattleMessages[cheatName] || `🚨 I just tried to cheat: ${cheatName}!`;
      const x = 50; // Center of character
      const y = 50; // Center of character
      
      // Note: For now, cheat emotes only show to other players
      // TODO: Add local emote display when CheatMenu is integrated with Lobby's emote system
      
      // Send emote to other players
      if (currentLobby.gamePhase === 'lobby') {
        emit('lobby_emote', { message: emoteMessage, x, y });
      } else if (currentLobby.gamePhase === 'battle') {
        emit('battle_emote', { message: emoteMessage, x, y });
      }
    }
  };

  const addFakePlayer = () => {
    setError('Nice try! But adding fake players is beyond even a cheater\'s power! 😈');
    setTimeout(() => setError(null), 3000);
  };

  const giveUnlimitedVotes = () => {
    setError('Unlimited votes? What is this, a democracy? 🗳️');
    setTimeout(() => setError(null), 3000);
  };

  const skipToVictory = () => {
    setError('Victory must be earned! Even cheaters have standards! 🏆');
    setTimeout(() => setError(null), 3000);
  };

  const revealAllCards = () => {
    setError('The mystery is half the fun! Keep guessing! 🃏');
    setTimeout(() => setError(null), 3000);
  };

  const autoWinTickets = () => {
    setError('Auto-win? Where\'s the fun in that? Get back to work! 💻');
    setTimeout(() => setError(null), 3000);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>🕹️ CHEATER&apos;S PARADISE 🕹️</DialogTitle>
          <DialogDescription className="sr-only">The forbidden cheat menu</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <div className="text-center">
            <div className="mb-2 text-sm font-bold text-red-400 sm:text-base">
              🚨 CHEAT DETECTED! 🚨
            </div>
            <p className="text-xs leading-relaxed text-yellow-300">
              Well, well, well... someone knows the ancient ways! 
            </p>
            <p className="mt-2 text-xs leading-relaxed text-gray-400">
              You&apos;ve unlocked the forbidden cheat menu, but don&apos;t expect much...
            </p>
          </div>

          <div className="border-t border-gray-600 pt-4">
            <h3 className="mb-3 text-center text-sm font-bold text-white">
              &quot;CHEAT&quot; OPTIONS
            </h3>
            
            <div className="grid gap-3 text-center sm:grid-cols-2">
              <RetroButton
                onClick={() => handleCheatAction('Add Fake Player', addFakePlayer)}
                size="sm"
                className="w-full text-center"
                variant="secondary"
              >
                👥 ADD FAKE PLAYER
              </RetroButton>
              
              <RetroButton
                onClick={() => handleCheatAction('Unlimited Votes', giveUnlimitedVotes)}
                size="sm"
                className="w-full text-center"
                variant="secondary"
              >
                🗳️ UNLIMITED VOTES
              </RetroButton>
              
              <RetroButton
                onClick={() => handleCheatAction('Skip to Victory', skipToVictory)}
                size="sm"
                className="w-full text-center"
                variant="secondary"
              >
                🏆 SKIP TO VICTORY
              </RetroButton>
              
              <RetroButton
                onClick={() => handleCheatAction('Reveal All Cards', revealAllCards)}
                size="sm"
                className="w-full text-center"
                variant="secondary"
              >
                🃏 REVEAL ALL CARDS
              </RetroButton>
              
              <RetroButton
                onClick={() => handleCheatAction('Auto-Win Tickets', autoWinTickets)}
                size="sm"
                className="w-full text-center"
                variant="secondary"
              >
                🎫 AUTO-WIN TICKETS
              </RetroButton>
            </div>
          </div>

          <p className="text-center text-xs leading-relaxed text-gray-400">
            🎭 &quot;Cheating is just another form of creativity!&quot; 🎭
          </p>
        </DialogBody>
        <DialogFooter>
          <RetroButton
            size="sm"
            onClick={() => {
              playButtonSelect();
              onClose();
            }}
            className="w-full text-center"
          >
            CLOSE (AND PRETEND THIS NEVER HAPPENED)
          </RetroButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
