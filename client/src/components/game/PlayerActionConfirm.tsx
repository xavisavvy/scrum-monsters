import { useEffect, useRef, type Ref } from 'react';
import { toast } from 'sonner';
import type { Player } from '@shared/gameEvents';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { ignoreTapsBriefly } from '@/lib/utils/ignoreTaps';
import {
  AlertDialog,
  AlertDialogBody,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { RetroButton } from '@/components/ui/retro-button';
import { usePlayerActions, type PlayerQuestion } from './usePlayerActions';

interface PlayerActionConfirmProps {
  player: Pick<Player, 'id' | 'name'>;
  /** null = closed. */
  question: PlayerQuestion | null;
  onClose: () => void;
  onCloseAutoFocus?: (e: Event) => void;
  contentRef?: Ref<HTMLDivElement>;
}

/**
 * The question before a host action on a player. It sends the action itself,
 * and closes a remove question that no longer applies. Keep it mounted with
 * question null, so it can fade out.
 */
export function PlayerActionConfirm({
  player,
  question,
  onClose,
  onCloseAutoFocus,
  contentRef,
}: PlayerActionConfirmProps) {
  const { canRemove, backOnline, send } = usePlayerActions(player.id);
  const isMobile = useIsMobile();
  // The dialog still renders while it fades out, so it keeps the last question.
  const lastQuestion = useRef<PlayerQuestion>('remove_co_host');
  if (question) lastQuestion.current = question;
  const shown = question ?? lastQuestion.current;
  const removeOpen = question === 'remove_player';

  // Callers may pass a new function on every render.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // The question no longer applies. Say why only if the player came back.
  useEffect(() => {
    if (!removeOpen || canRemove) return;
    onCloseRef.current();
    if (backOnline) {
      // Same id as the server's refusal, so it shows once.
      toast.info(`${player.name} is back online.`, { id: 'game-error-target_online' });
    }
  }, [removeOpen, canRemove, backOnline, player.name]);

  // On a phone these buttons lie over the host's Reveal cards and End session.
  const guardDoubleTap = () => {
    if (isMobile) ignoreTapsBriefly();
  };

  const copy = {
    transfer_host: {
      title: `Make ${player.name} the host?`,
      body: `${player.name} becomes the host and you become a regular player. Only the host can hand off the role or manage co-hosts.`,
      action: 'Make host',
    },
    remove_co_host: {
      title: `Remove ${player.name} as co-host?`,
      body: 'They will lose the host controls they were given. They stay in the game.',
      action: 'Remove co-host',
    },
    remove_player: {
      title: `Remove ${player.name}?`,
      body: 'They can rejoin with the invite link or code. Their votes and any co-host role are not kept.',
      action: 'Remove player',
    },
  }[shown];

  return (
    <AlertDialog open={question !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent ref={contentRef} onCloseAutoFocus={onCloseAutoFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle className="break-words">{copy.title}</AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogBody>
          <AlertDialogDescription>{copy.body}</AlertDialogDescription>
        </AlertDialogBody>
        <AlertDialogFooter>
          <AlertDialogCancel asChild>
            <RetroButton variant="secondary" className="min-h-[44px]" onClick={guardDoubleTap}>Cancel</RetroButton>
          </AlertDialogCancel>
          <RetroButton
            // Red is kept for ending the game on phones (D-22).
            variant={shown === 'transfer_host' ? 'primary' : isMobile ? 'secondary' : 'accent'}
            className="min-h-[44px]"
            onClick={() => {
              guardDoubleTap();
              // Already closing: the first press sent it.
              if (!question) return;
              send(question);
              onClose();
            }}
          >
            {copy.action}
          </RetroButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
