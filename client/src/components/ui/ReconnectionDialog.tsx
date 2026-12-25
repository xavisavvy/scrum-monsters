import { useState } from 'react';
import { AlertTriangle, RefreshCw, HelpCircle } from 'lucide-react';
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
import { useWebSocket } from '@/lib/stores/useWebSocket';

interface ReconnectionDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onRefreshPage: () => void;
}

export function ReconnectionDialog({ isOpen, onClose, onRefreshPage }: ReconnectionDialogProps) {
  const { reconnection, manualRetry, clearReconnectionState } = useWebSocket();
  const [showTroubleshooting, setShowTroubleshooting] = useState(false);

  const handleRetry = () => {
    manualRetry();
  };

  const handleDismiss = () => {
    clearReconnectionState();
    onClose();
  };

  const handleRefresh = () => {
    onRefreshPage();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="md" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3 !text-red-400">
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            Connection Lost
          </DialogTitle>
        </DialogHeader>

        <DialogBody className="space-y-3">
          <DialogDescription>
            We&apos;ve lost connection to the game server after {reconnection.maxAttempts} attempts.
            Your game progress is saved and you can continue once reconnected.
          </DialogDescription>

          {!showTroubleshooting ? (
            <button
              onClick={() => setShowTroubleshooting(true)}
              className="flex min-h-[44px] items-center gap-2 text-left text-xs text-blue-400 hover:text-blue-300"
            >
              <HelpCircle className="w-4 h-4" />
              Show troubleshooting tips
            </button>
          ) : (
            <div className="bg-gray-800 p-3 rounded border border-gray-600 text-xs leading-relaxed">
              <h4 className="font-semibold text-gray-300 mb-2">Troubleshooting:</h4>
              <ul className="list-disc list-inside space-y-1 text-gray-400">
                <li>Check your internet connection</li>
                <li>Disable VPN if using one</li>
                <li>Try refreshing the page</li>
                <li>Contact support if issues persist</li>
              </ul>
              <button
                onClick={() => setShowTroubleshooting(false)}
                className="min-h-[44px] text-xs text-blue-400 hover:text-blue-300"
              >
                Hide tips
              </button>
            </div>
          )}
        </DialogBody>

        <DialogFooter className="flex-col sm:flex-row-reverse sm:justify-start">
          <RetroButton
            onClick={handleRetry}
            variant="primary"
            size="sm"
            className="gap-2 sm:flex-1"
            disabled={reconnection.status === 'reconnecting'}
          >
            <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
            Try Again
          </RetroButton>
          <div className="flex gap-3 sm:contents">
            <RetroButton onClick={handleRefresh} variant="secondary" size="sm" className="flex-1">
              Refresh Page
            </RetroButton>
            <RetroButton onClick={handleDismiss} variant="secondary" size="sm" className="flex-1 sm:flex-none">
              Dismiss
            </RetroButton>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
