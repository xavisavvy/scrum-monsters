import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from '@/components/ui/dialog';
import { RetroButton } from '@/components/ui/retro-button';
import type { Lobby, Player, TimerSettings, JiraSettings, EstimationSettings, EstimationScaleType } from '@/lib/gameTypes';
import { ESTIMATION_SCALES } from '@/lib/gameTypes';
import { useState } from 'react';
import { isSafeJiraBaseUrl } from '@shared/jiraUrl';
import { useCanPerform } from '@/lib/permissions';
import { getGameMode } from '@shared/gameMode';
import { GameModeToggle } from './GameModeToggle';
import { GameModeBadge } from './GameModeBadge';
import { GAME_MODE_HINTS } from './gameModeCopy';

/**
 * Jira base URL input (WR-03). The server only stores an empty value or an
 * absolute http(s) URL, so the field keeps its own draft and sends a value
 * only once it is empty or valid: typing "h", "ht", ... no longer round-trips
 * through the server, which would drop each partial value and blank the
 * field. The dialog content unmounts on close, so each open starts from the
 * lobby's current value.
 */
export function JiraBaseUrlField({
  value,
  onJiraUpdate,
}: {
  value?: string;
  onJiraUpdate: (settings: JiraSettings) => void;
}) {
  const [draft, setDraft] = useState(value ?? '');
  const trimmed = draft.trim();
  const invalid = trimmed !== '' && !isSafeJiraBaseUrl(trimmed);

  return (
    <div>
      <label className="block text-sm font-medium text-gray-300 mb-2" htmlFor='jiraBaseUrl'>
        JIRA Base URL
      </label>
      <input
        id='jiraBaseUrl'
        name='jiraBaseUrl'
        type="url"
        placeholder="https://yourcompany.atlassian.net/browse/"
        className="retro-input w-full"
        value={draft}
        aria-invalid={invalid}
        aria-describedby='jiraBaseUrlHelp'
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          const nextTrimmed = next.trim();
          if (nextTrimmed === '') {
            onJiraUpdate({ baseUrl: undefined });
          } else if (isSafeJiraBaseUrl(nextTrimmed)) {
            onJiraUpdate({ baseUrl: nextTrimmed });
          }
        }}
      />
      {invalid ? (
        <p id='jiraBaseUrlHelp' className="text-xs text-red-400 mt-1">
          Enter a full URL starting with http:// or https://
        </p>
      ) : (
        <p id='jiraBaseUrlHelp' className="text-xs text-gray-400 mt-1">
          🔗 When set, ticket names become clickable links to your JIRA instance
        </p>
      )}
    </div>
  );
}

interface LobbySettingsDialogProps {
  currentLobby: Lobby;
  currentPlayer: Player | null;
  onTimerUpdate: (settings: TimerSettings) => void;
  onJiraUpdate: (settings: JiraSettings) => void;
  onEstimationUpdate: (settings: EstimationSettings) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function LobbySettingsDialog({
  currentLobby,
  currentPlayer,
  onTimerUpdate,
  onJiraUpdate,
  onEstimationUpdate,
  open,
  onOpenChange,
}: LobbySettingsDialogProps) {
  // Host and co-host may edit settings; render nothing for everyone else
  const canEdit = useCanPerform('lobby_settings');
  if (!canEdit) return null;

  // The dialog is only opened from Lobby.tsx (lobby phase), so today the locked
  // branch is reached only in tests. It stays as the cheap, defensive D-17 state;
  // the server's game_mode_locked check is the authority.
  const locked = currentLobby.gamePhase !== 'lobby';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <RetroButton size="sm" variant="secondary">
          ⚙️ Lobby Settings
        </RetroButton>
      </DialogTrigger>
      <DialogContent className="bg-gray-900 border-gray-600 text-white max-w-md w-[95vw] sm:w-full max-h-[80vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold retro-text-glow">⚙️ Lobby Settings</DialogTitle>
          <DialogDescription className="text-gray-400">
            Configure settings for this lobby session
          </DialogDescription>
        </DialogHeader>

        {/* Estimation Timer Section */}
        <div className="space-y-6">
          <div>
            <h3 className="text-lg font-semibold text-gray-200 mb-4">Game Mode</h3>
            {canEdit ? (
              <GameModeToggle
                disabled={locked}
                describedById={locked ? 'gameModeLockedReason' : undefined}
              />
            ) : (
              <GameModeBadge showHint={false} />
            )}
            <p className="text-xs text-gray-400 mt-2">{GAME_MODE_HINTS[getGameMode(currentLobby)]}</p>
            {locked && (
              <p id="gameModeLockedReason" className="text-xs text-gray-400 mt-1">
                🔒 Locked until the game ends
              </p>
            )}
          </div>

          <div>
            <h3 className="text-lg font-semibold text-gray-200 mb-4">Estimation Timer</h3>
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    className="w-4 h-4 text-blue-600 bg-gray-700 border-gray-600 rounded focus:ring-blue-500 focus:ring-2"
                    checked={currentLobby.timerSettings?.enabled || false}
                    onChange={(e) => onTimerUpdate({
                      enabled: e.target.checked,
                      durationMinutes: currentLobby.timerSettings?.durationMinutes || 5
                    })}
                  />
                  <span className="text-sm font-medium">Enable estimation timer</span>
                </label>
              </div>

              {currentLobby.timerSettings?.enabled && (
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-300" htmlFor="timerDuration">
                    Timer Duration
                  </label>
                  <select
                    name='timerDuration'
                    className="retro-input w-full"
                    value={currentLobby.timerSettings?.durationMinutes || 5}
                    onChange={(e) => onTimerUpdate({
                      enabled: true,
                      durationMinutes: parseInt(e.target.value)
                    })}
                  >
                    <option value={1}>1 minute</option>
                    <option value={2}>2 minutes</option>
                    <option value={3}>3 minutes</option>
                    <option value={5}>5 minutes</option>
                    <option value={10}>10 minutes</option>
                    <option value={15}>15 minutes</option>
                  </select>
                  <p className="text-xs text-gray-400">
                    ⏰ Scores will auto-reveal when timer expires
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* JIRA Integration Section */}
          <div className="border-t border-gray-700 pt-6">
            <h3 className="text-lg font-semibold text-gray-200 mb-4">JIRA Integration</h3>
            <div className="space-y-3">
              <JiraBaseUrlField
                value={currentLobby.jiraSettings?.baseUrl}
                onJiraUpdate={onJiraUpdate}
              />
            </div>
          </div>

          {/* Estimation Scale Section */}
          <div className="border-t border-gray-700 pt-6">
            <h3 className="text-lg font-semibold text-gray-200 mb-4">Estimation Scale</h3>
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-300" htmlFor='estimationScaleType'>
                  Scale Type
                </label>
                <select
                  name='estimationScaleType'
                  className="retro-input w-full"
                  value={currentLobby.estimationSettings?.scaleType || 'fibonacci'}
                  // SIMPLE-10: spread current settings so no edit drops autoReveal/autoAdvance
                  onChange={(e) => onEstimationUpdate({
                    ...currentLobby.estimationSettings,
                    scaleType: e.target.value as EstimationScaleType,
                    customTshirtMapping: currentLobby.estimationSettings?.customTshirtMapping
                  })}
                >
                  <option value="fibonacci">Fibonacci (1, 2, 3, 5, 8, 13...)</option>
                  <option value="doubling">Doubling (1, 2, 4, 8, 16, 32...)</option>
                  <option value="tshirt">T-Shirt Sizes (XS, S, M, L, XL)</option>
                </select>
              </div>

              {/* Phase 42-02a / FIX-05: host-only auto-advance toggle (default OFF) */}
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="w-4 h-4 text-blue-600 bg-gray-700 border-gray-600 rounded focus:ring-blue-500 focus:ring-2"
                  checked={currentLobby.estimationSettings?.autoAdvance ?? false}
                  onChange={(e) => onEstimationUpdate({
                    ...currentLobby.estimationSettings,
                    scaleType: currentLobby.estimationSettings?.scaleType ?? 'fibonacci',
                    customTshirtMapping: currentLobby.estimationSettings?.customTshirtMapping,
                    autoAdvance: e.target.checked,
                  })}
                  disabled={!canEdit || currentLobby?.gamePhase !== 'lobby'}
                />
                <span className="text-sm font-medium">Auto-advance to next ticket on consensus ({currentLobby.consensusSettings?.countdownSeconds || 5}s countdown{getGameMode(currentLobby) === 'simple' ? '' : ', after the team attack'})</span>
              </label>

              {/* SIMPLE-10 / D-25: Simple-only auto-reveal toggle (default OFF) */}
              {getGameMode(currentLobby) === 'simple' && (
                <div className="space-y-2">
                  <h4 className="text-sm font-semibold text-gray-300">Simple mode</h4>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="w-4 h-4 text-blue-600 bg-gray-700 border-gray-600 rounded focus:ring-blue-500 focus:ring-2"
                      checked={currentLobby.estimationSettings?.autoReveal ?? false}
                      onChange={(e) => onEstimationUpdate({
                        ...currentLobby.estimationSettings,
                        scaleType: currentLobby.estimationSettings?.scaleType ?? 'fibonacci',
                        autoReveal: e.target.checked,
                      })}
                      disabled={!canEdit || currentLobby?.gamePhase !== 'lobby'}
                    />
                    <span className="text-sm font-medium">Auto-reveal when everyone has voted</span>
                  </label>
                  <p className="text-xs text-gray-400">Off: the host reveals the cards.</p>

                  {/* Phase 58 D-22: may change mid-game, so it is not tied to the phase */}
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="w-4 h-4 text-blue-600 bg-gray-700 border-gray-600 rounded focus:ring-blue-500 focus:ring-2"
                      checked={currentLobby.estimationSettings?.throwingEnabled !== false}
                      onChange={(e) => onEstimationUpdate({
                        ...currentLobby.estimationSettings,
                        scaleType: currentLobby.estimationSettings?.scaleType ?? 'fibonacci',
                        throwingEnabled: e.target.checked,
                      })}
                      disabled={!canEdit}
                    />
                    <span className="text-sm font-medium">Let players throw things</span>
                  </label>
                  <p className="text-xs text-gray-400">A bit of fun while waiting. It never changes a vote.</p>
                </div>
              )}

              {/* T-shirt size point mapping */}
              {(currentLobby.estimationSettings?.scaleType || 'fibonacci') === 'tshirt' && (
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-300" htmlFor='customTshirtMapping'>
                    T-Shirt Size Point Values
                  </label>
                  <div className="grid grid-cols-5 gap-2" id='customTshirtMapping'>
                    {['XS', 'S', 'M', 'L', 'XL'].map(size => (
                      <div key={size} className="space-y-1">
                        <label className="block text-xs text-gray-400 text-center">{size}</label>
                        <input
                          type="number"
                          min="0"
                          className="retro-input w-full text-center text-xs"
                          value={currentLobby.estimationSettings?.customTshirtMapping?.[size] || ESTIMATION_SCALES.tshirt.pointMapping![size]}
                          onChange={(e) => {
                            const newMapping = {
                              ...ESTIMATION_SCALES.tshirt.pointMapping,
                              ...currentLobby.estimationSettings?.customTshirtMapping,
                              [size]: parseInt(e.target.value) || 0
                            };
                            onEstimationUpdate({
                              ...currentLobby.estimationSettings,
                              scaleType: 'tshirt',
                              customTshirtMapping: newMapping
                            });
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
