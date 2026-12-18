import { useEffect, useRef } from 'react';
import { GAME_MODES, getGameMode, type GameMode } from '@shared/gameMode';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useCanPerform } from '@/lib/permissions';
import { confirmGameMode, requestGameMode } from '@/lib/utils/gameModeRequest';
import { GAME_MODE_LABELS } from './gameModeCopy';

/**
 * Battle | Simple segmented radiogroup. The selected segment follows the
 * store (server-confirmed); a click only emits a request.
 */
export function GameModeToggle({
  disabled = false,
  describedById,
  className,
}: {
  disabled?: boolean;
  describedById?: string;
  className?: string;
}) {
  const canEdit = useCanPerform('lobby_settings');
  const currentMode = useGameState((s) => getGameMode(s.currentLobby));
  const { emit } = useWebSocket();
  const pending = useGameState((s) => s.pendingGameMode);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Server confirmed the switch: remember it with the presets (D-11).
  useEffect(() => {
    if (pending && currentMode === pending) confirmGameMode(pending);
  }, [currentMode, pending]);

  if (!canEdit) return null;

  const request = (mode: GameMode) => {
    if (disabled || pending || mode === currentMode) return;
    requestGameMode(mode, () => emit('update_game_mode', { gameMode: mode }));
  };

  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    const count = GAME_MODES.length;
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (index + 1) % count;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (index - 1 + count) % count;
    if (next === null) return;
    e.preventDefault();
    buttonRefs.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label="Game mode"
      aria-busy={pending !== null}
      aria-disabled={disabled || undefined}
      aria-describedby={describedById}
      className={['flex gap-2', className].filter(Boolean).join(' ')}
    >
      {GAME_MODES.map((mode, index) => {
        const selected = currentMode === mode;
        return (
          <button
            key={mode}
            ref={(el) => {
              buttonRefs.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            tabIndex={selected ? 0 : -1}
            onClick={() => request(mode)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={[
              'min-h-[44px] min-w-[44px] flex-1 sm:flex-none px-3 rounded border-2 text-xs font-bold uppercase font-jrpg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ffd700]',
              selected
                ? 'bg-gray-800 border-[#ffd700] text-[#ffd700]'
                : 'bg-gray-800 border-gray-600 text-gray-300',
              disabled ? 'opacity-50 cursor-not-allowed' : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {GAME_MODE_LABELS[mode]}
          </button>
        );
      })}
    </div>
  );
}
