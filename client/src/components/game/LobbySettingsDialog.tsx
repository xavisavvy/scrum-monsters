import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from '@/components/ui/dialog';
import { RetroButton } from '@/components/ui/retro-button';
import { SettingsSection } from '@/components/ui/SettingsSection';
import type { Lobby, Player, TimerSettings, JiraSettings, EstimationSettings, EstimationScaleType } from '@/lib/gameTypes';
import { ESTIMATION_SCALES } from '@/lib/gameTypes';
import { useId, useState, type ReactNode } from 'react';
import { isSafeJiraBaseUrl } from '@shared/jiraUrl';
import { useCanPerform } from '@/lib/permissions';
import { getGameMode } from '@shared/gameMode';
import { GameModeToggle } from './GameModeToggle';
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
      <label className="mb-2 block text-xs text-gray-300" htmlFor='jiraBaseUrl'>
        JIRA Base URL
      </label>
      <input
        id='jiraBaseUrl'
        name='jiraBaseUrl'
        type="url"
        placeholder="Paste your URL"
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
        <p id='jiraBaseUrlHelp' className="mt-2 text-xs leading-relaxed text-red-400">
          Enter a full URL starting with http:// or https://
        </p>
      ) : (
        <p id='jiraBaseUrlHelp' className="mt-2 text-xs leading-relaxed text-gray-400">
          🔗 When set, ticket names become clickable links to your JIRA instance.
          For example: <span className="break-all">https://yourcompany.atlassian.net/browse/</span>
        </p>
      )}
    </div>
  );
}

/** The values behind each scale. Shown under the select, which is too narrow for them. */
const SCALE_VALUES: Record<EstimationScaleType, string> = {
  fibonacci: '1, 2, 3, 5, 8, 13...',
  doubling: '1, 2, 4, 8, 16, 32...',
  tshirt: 'XS, S, M, L, XL',
};

/** A checkbox whose whole row is the touch target, with an optional helper line. */
function CheckRow({
  checked,
  onChange,
  disabled,
  children,
  help,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  children: ReactNode;
  help?: string;
}) {
  const helpId = useId();
  return (
    <div>
      <label
        className={`flex min-h-[44px] items-center gap-3 py-1 ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
      >
        <input
          type="checkbox"
          className="h-5 w-5 shrink-0 accent-[#ffd700] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffd700]"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          disabled={disabled}
          aria-describedby={help ? helpId : undefined}
        />
        <span className="min-w-0 text-xs leading-relaxed">{children}</span>
      </label>
      {help && (
        <p id={helpId} className="pl-8 text-xs leading-relaxed text-gray-400">
          {help}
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
  /** The phone lobby opens it from its menu. */
  hideTrigger?: boolean;
}

export function LobbySettingsDialog({
  currentLobby,
  currentPlayer,
  onTimerUpdate,
  onJiraUpdate,
  onEstimationUpdate,
  open,
  onOpenChange,
  hideTrigger = false,
}: LobbySettingsDialogProps) {
  // Host and co-host may edit settings; render nothing for everyone else
  const canEdit = useCanPerform('lobby_settings');
  if (!canEdit) return null;

  // The dialog is only opened from Lobby.tsx (lobby phase), so today the locked
  // branch is reached only in tests. It stays as the cheap, defensive D-17 state;
  // the server's game_mode_locked check is the authority.
  const locked = currentLobby.gamePhase !== 'lobby';
  const mode = getGameMode(currentLobby);
  const scaleType = currentLobby.estimationSettings?.scaleType || 'fibonacci';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {!hideTrigger && (
        <DialogTrigger asChild>
          <RetroButton size="sm" variant="secondary">
            ⚙️ Lobby Settings
          </RetroButton>
        </DialogTrigger>
      )}
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle>⚙️ Lobby Settings</DialogTitle>
          <DialogDescription>Configure settings for this lobby session</DialogDescription>
        </DialogHeader>

        <DialogBody className="grid content-start items-start gap-4 md:grid-cols-2">
          <div className="grid min-w-0 gap-4">
            <SettingsSection title="Game Mode">
              <GameModeToggle
                disabled={locked}
                describedById={locked ? 'gameModeLockedReason' : undefined}
              />
              <p className="text-xs leading-relaxed text-gray-400">{GAME_MODE_HINTS[mode]}</p>
              {locked && (
                <p id="gameModeLockedReason" className="text-xs leading-relaxed text-gray-400">
                  🔒 Locked until the game ends
                </p>
              )}
            </SettingsSection>

            <SettingsSection title="Estimation Timer">
              <CheckRow
                checked={currentLobby.timerSettings?.enabled || false}
                onChange={(enabled) => onTimerUpdate({
                  enabled,
                  durationMinutes: currentLobby.timerSettings?.durationMinutes || 5
                })}
              >
                Enable estimation timer
              </CheckRow>

              {currentLobby.timerSettings?.enabled && (
                <div className="space-y-2">
                  <label className="block text-xs text-gray-300" htmlFor="timerDuration">
                    Timer Duration
                  </label>
                  <select
                    id="timerDuration"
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
                  <p className="text-xs leading-relaxed text-gray-400">
                    ⏰ Scores will auto-reveal when timer expires
                  </p>
                </div>
              )}
            </SettingsSection>

            <SettingsSection title="JIRA Integration">
              <JiraBaseUrlField
                value={currentLobby.jiraSettings?.baseUrl}
                onJiraUpdate={onJiraUpdate}
              />
            </SettingsSection>
          </div>

          <div className="grid min-w-0 gap-4">
            <SettingsSection title="Estimation Scale">
              <div className="space-y-2">
                <label className="block text-xs text-gray-300" htmlFor='estimationScaleType'>
                  Scale Type
                </label>
                <select
                  id='estimationScaleType'
                  name='estimationScaleType'
                  className="retro-input w-full"
                  aria-describedby="estimationScaleValues"
                  value={scaleType}
                  // SIMPLE-10: spread current settings so no edit drops autoReveal/autoAdvance
                  onChange={(e) => onEstimationUpdate({
                    ...currentLobby.estimationSettings,
                    scaleType: e.target.value as EstimationScaleType,
                    customTshirtMapping: currentLobby.estimationSettings?.customTshirtMapping
                  })}
                >
                  <option value="fibonacci">Fibonacci</option>
                  <option value="doubling">Doubling</option>
                  <option value="tshirt">T-Shirt Sizes</option>
                </select>
                <p id="estimationScaleValues" className="text-xs leading-relaxed text-gray-400">
                  {SCALE_VALUES[scaleType]}
                </p>
              </div>

              {/* T-shirt size point mapping */}
              {scaleType === 'tshirt' && (
                <div className="space-y-2" role="group" aria-labelledby="tshirtMappingLabel">
                  <div id="tshirtMappingLabel" className="text-xs text-gray-300">
                    T-Shirt Size Point Values
                  </div>
                  <div className="grid grid-cols-5 gap-2">
                    {['XS', 'S', 'M', 'L', 'XL'].map(size => (
                      <div key={size} className="min-w-0 space-y-1">
                        <label className="block text-center text-xs text-gray-400" htmlFor={`tshirt-${size}`}>{size}</label>
                        <input
                          id={`tshirt-${size}`}
                          type="number"
                          min="0"
                          className="retro-input no-spinner min-h-[44px] w-full text-center text-xs"
                          style={{ paddingInline: 4 }}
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

              {/* Phase 42-02a / FIX-05: host-only auto-advance toggle (default OFF) */}
              <CheckRow
                checked={currentLobby.estimationSettings?.autoAdvance ?? false}
                onChange={(autoAdvance) => onEstimationUpdate({
                  ...currentLobby.estimationSettings,
                  scaleType: currentLobby.estimationSettings?.scaleType ?? 'fibonacci',
                  customTshirtMapping: currentLobby.estimationSettings?.customTshirtMapping,
                  autoAdvance,
                })}
                disabled={!canEdit || currentLobby?.gamePhase !== 'lobby'}
              >
                {`Auto-advance to next ticket on consensus (${currentLobby.consensusSettings?.countdownSeconds || 5}s countdown${mode === 'simple' ? '' : ', after the team attack'})`}
              </CheckRow>
            </SettingsSection>

            {/* SIMPLE-10 / D-25: Simple-only auto-reveal toggle (default OFF) */}
            {mode === 'simple' && (
              <SettingsSection title="Simple mode">
                <CheckRow
                  checked={currentLobby.estimationSettings?.autoReveal ?? false}
                  onChange={(autoReveal) => onEstimationUpdate({
                    ...currentLobby.estimationSettings,
                    scaleType: currentLobby.estimationSettings?.scaleType ?? 'fibonacci',
                    autoReveal,
                  })}
                  disabled={!canEdit || currentLobby?.gamePhase !== 'lobby'}
                  help="Off: the host reveals the cards."
                >
                  Auto-reveal when everyone has voted
                </CheckRow>

                {/* Phase 58 D-22: may change mid-game, so it is not tied to the phase */}
                <CheckRow
                  checked={currentLobby.estimationSettings?.throwingEnabled !== false}
                  onChange={(throwingEnabled) => onEstimationUpdate({
                    ...currentLobby.estimationSettings,
                    scaleType: currentLobby.estimationSettings?.scaleType ?? 'fibonacci',
                    throwingEnabled,
                  })}
                  disabled={!canEdit}
                  help="A bit of fun while waiting. It never changes a vote."
                >
                  Let players throw things
                </CheckRow>
              </SettingsSection>
            )}
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
