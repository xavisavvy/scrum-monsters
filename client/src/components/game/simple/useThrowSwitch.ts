import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useCanPerform } from '@/lib/permissions';
import { LobbySettingsStorage } from '@/lib/utils/lobbySettingsStorage';

/**
 * The host's throwing switch without its look (Phase 58 D-22).
 * Client gating is UX; the server re-checks `lobby_settings`.
 */
export function useThrowSwitch(): { canEdit: boolean; on: boolean; toggle: () => void } {
  const canEdit = useCanPerform('lobby_settings');
  const settings = useGameState((s) => s.currentLobby?.estimationSettings);
  const emit = useWebSocket((s) => s.emit);

  const on = settings?.throwingEnabled !== false;

  const toggle = () => {
    // The server replaces the settings as a whole, so send all of them.
    const estimationSettings = {
      ...settings,
      scaleType: settings?.scaleType ?? 'fibonacci',
      throwingEnabled: !on,
    };
    emit('update_estimation_settings', { estimationSettings });
    // Only this choice is remembered: a co-host's own saved scale and other
    // settings are not the lobby's.
    LobbySettingsStorage.updateEstimationSettings({
      scaleType: 'fibonacci',
      ...LobbySettingsStorage.loadSettings().estimationSettings,
      throwingEnabled: !on,
    });
  };

  return { canEdit, on, toggle };
}
