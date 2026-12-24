import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useCanPerform } from '@/lib/permissions';
import { LobbySettingsStorage } from '@/lib/utils/lobbySettingsStorage';
import { PixelArt } from './table/PixelArt';
import { ITEM_ART } from './table/throwArt';

/**
 * The host's one-tap throwing switch (Phase 58 D-22). It sits absolutely in
 * the host bar's empty left gutter, so it takes no room from the buttons.
 * Client gating is UX; the server re-checks `lobby_settings`.
 */
export function ThrowSwitch() {
  const canEdit = useCanPerform('lobby_settings');
  const settings = useGameState((s) => s.currentLobby?.estimationSettings);
  const { emit } = useWebSocket();
  if (!canEdit) return null;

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

  return (
    <button
      type="button"
      // Holds the word on the button, so voice control can find it (WCAG 2.5.3).
      aria-label={`Throwing: ${on ? 'On' : 'Off'}`}
      aria-pressed={on}
      title={
        on
          ? 'Throwing is on. Turn it off for everyone.'
          : 'Throwing is off. Turn it on for everyone.'
      }
      onClick={toggle}
      className={`absolute flex h-11 w-11 flex-col items-center justify-center rounded border-2 border-gray-600 bg-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffd700] ${on ? '' : 'border-dashed'}`}
      style={{ left: 'max(8px, env(safe-area-inset-left))', top: 8 }}
    >
      <span className="relative block">
        <PixelArt grid={ITEM_ART.tomato} size={18} />
        {!on && (
          <span
            aria-hidden="true"
            className="absolute -left-[2px] top-2 h-[2px] w-[22px] rotate-45 bg-[#d1d5db]"
          />
        )}
      </span>
      <span className="text-xs leading-[14px] text-white">{on ? 'On' : 'Off'}</span>
    </button>
  );
}
