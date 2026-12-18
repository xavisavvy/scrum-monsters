import { toast } from 'sonner';
import { getGameMode, type GameMode } from '@shared/gameMode';
import { useGameState } from '@/lib/stores/useGameState';
import { LobbySettingsStorage } from '@/lib/utils/lobbySettingsStorage';

/**
 * Shared game-mode request lifecycle (WR-02). The header toggle and the
 * settings-dialog toggle can both be mounted, so the pending mode lives in the
 * store and the timer lives here, outliving any one component instance.
 */

export const GAME_MODE_CONFIRM_TIMEOUT_MS = 3000;
export const GAME_MODE_FAILED_MESSAGE = "Couldn't change the game mode. Try again.";
const ERROR_TOAST_ID = 'game-mode-error';

let timer: ReturnType<typeof setTimeout> | null = null;
/** Survives a timeout so a late confirmation still saves the D-11 preset. */
let lastRequested: GameMode | null = null;

function clearTimer(): void {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
}

/** Record a request: set shared pending, arm the timeout, then emit. */
export function requestGameMode(mode: GameMode, send: () => void): void {
  const state = useGameState.getState();
  if (state.pendingGameMode) return;
  lastRequested = mode;
  state.setPendingGameMode(mode);
  send();
  clearTimer();
  timer = setTimeout(() => {
    timer = null;
    const s = useGameState.getState();
    s.setPendingGameMode(null);
    // The confirmation may have landed without the listener firing.
    if (getGameMode(s.currentLobby) === mode) {
      confirmGameMode(mode);
      return;
    }
    toast.error(GAME_MODE_FAILED_MESSAGE, { id: ERROR_TOAST_ID, duration: 5000 });
  }, GAME_MODE_CONFIRM_TIMEOUT_MS);
}

/**
 * The server confirmed `mode`. Saves the preset when this client asked for it
 * (including after a timeout) and retracts a stale failure toast.
 */
export function confirmGameMode(mode: GameMode, changedByName?: string): void {
  if (lastRequested !== mode) return;
  const me = useGameState.getState().currentPlayer?.name;
  if (changedByName && me && changedByName !== me) return;
  clearTimer();
  lastRequested = null;
  useGameState.getState().setPendingGameMode(null);
  toast.dismiss(ERROR_TOAST_ID);
  LobbySettingsStorage.updateGameMode(mode);
}

/** Any game_error while a request is pending ends it; the error toast is the only one shown. */
export function failGameModeRequest(): void {
  if (!useGameState.getState().pendingGameMode) return;
  clearTimer();
  lastRequested = null;
  useGameState.getState().setPendingGameMode(null);
}

/** Test helper. */
export function resetGameModeRequest(): void {
  clearTimer();
  lastRequested = null;
}
