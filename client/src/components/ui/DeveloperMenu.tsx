import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { RetroButton } from './retro-button';

interface DeveloperMenuProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenCharacterTools: () => void;
  onOpenBossTools: () => void;
}

export function DeveloperMenu({ isOpen, onClose, onOpenCharacterTools, onOpenBossTools }: DeveloperMenuProps) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="sm" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>🔧 Developer Tools</DialogTitle>
          <DialogDescription>
            Press <kbd className="rounded bg-gray-700 px-1 py-0.5 text-xs">`</kbd> to toggle
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3">
            <RetroButton
              onClick={() => {
                onOpenCharacterTools();
                onClose();
              }}
              className="w-full"
            >
              🎭 Character Tools
            </RetroButton>
            
            <RetroButton
              onClick={() => {
                onOpenBossTools();
                onClose();
              }}
              className="w-full"
            >
              👹 Boss Tools
            </RetroButton>
            
            <RetroButton
              onClick={onClose}
              variant="secondary"
              className="w-full"
            >
              Cancel
            </RetroButton>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
