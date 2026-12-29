import { GameButton } from '@/components/ui/GameButton';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useGameState } from '@/lib/stores/useGameState';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { cn } from '@/lib/utils';

export function LobbyReadyButton({ className }: { className?: string } = {}) {
  const press = useIsMobile() ? 'tap' : 'click';
  const { emit } = useWebSocket();
  const currentPlayer = useGameState((s) => s.currentPlayer);
  const isReady = currentPlayer?.isReady ?? false;

  const handleToggle = () => {
    emit('toggle_ready', { ready: !isReady });
  };

  return (
    <div data-hint-target="lobby-ready">
      <GameButton
        onClick={handleToggle}
        variant={isReady ? 'primary' : 'secondary'}
        size="md"
        aria-pressed={isReady}
        aria-label={isReady ? `Ready - ${press} to unready` : `Not ready - ${press} to ready up`}
        className={cn('min-w-[120px]', className)}
      >
        {isReady ? '\u2713 Ready' : 'Ready Up'}
      </GameButton>
    </div>
  );
}
