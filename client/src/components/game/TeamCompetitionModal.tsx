import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { TeamScoreboard } from './TeamScoreboard';

interface TeamCompetitionModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/** Closes on Escape, on a click outside and from the close button. */
export function TeamCompetitionModal({ isOpen, onClose }: TeamCompetitionModalProps) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>🏆 Team Competition</DialogTitle>
          <DialogDescription className="sr-only">Developers against QA, live scores</DialogDescription>
        </DialogHeader>
        {/* Nothing inside takes focus, so the body itself must, to scroll by keyboard. */}
        <DialogBody
          tabIndex={0}
          role="region"
          aria-label="Team scores"
          className="focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#ffd700]"
        >
          <TeamScoreboard />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
