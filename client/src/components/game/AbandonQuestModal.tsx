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

interface AbandonQuestModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  /** Optional copy overrides; defaults are the quest wording used by Battle. */
  title?: string;
  body?: string;
  confirmLabel?: string;
}

export function AbandonQuestModal({ isOpen, onClose, onConfirm, title, body, confirmLabel }: AbandonQuestModalProps) {
  return (
    <AlertDialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent size="md">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-center !text-red-400">
            {title ? `⚠️ ${title} ⚠️` : '⚠️ Abandon Quest? ⚠️'}
          </AlertDialogTitle>
        </AlertDialogHeader>

        <AlertDialogBody>
          <AlertDialogDescription asChild>
            <div className="space-y-3 text-center">
              {body ? (
                <p className="text-yellow-300">{body}</p>
              ) : (
                <>
                  <p className="text-yellow-300">Are you sure you want to abandon this quest?</p>
                  <p>All progress will be lost and you&apos;ll return to the lobby.</p>
                </>
              )}
              <p className="text-red-300">This action cannot be undone!</p>
            </div>
          </AlertDialogDescription>
        </AlertDialogBody>

        <AlertDialogFooter className="flex-row sm:justify-center">
          {/* Focused on open, so a stray Enter never ends the game. */}
          <AlertDialogCancel asChild>
            <RetroButton variant="secondary" size="sm" className="h-auto flex-1">
              Cancel
            </RetroButton>
          </AlertDialogCancel>
          <RetroButton
            size="sm"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className="flex-1 bg-red-600 hover:bg-red-700 border-red-500"
          >
            {confirmLabel ?? 'Abandon Quest'}
          </RetroButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
