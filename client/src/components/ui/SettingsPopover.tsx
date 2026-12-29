import { useId, useState } from 'react';
import { X } from 'lucide-react';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { RetroButton } from '@/components/ui/retro-button';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { SettingsSection } from '@/components/ui/SettingsSection';
import { overlayBodyClass, overlayCloseClass } from '@/components/ui/overlay-shell';
import { useReturnFocus } from '@/components/ui/useReturnFocus';
import { BossMusicSection } from '@/components/ui/BossMusicSection';
import { useAudio } from '@/lib/stores/useAudio';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useQuality } from '@/lib/settings/qualitySettings';
import { useThrowPrefs } from '@/lib/settings/throwPrefs';
import { isSimpleMode } from '@shared/gameMode';
import type { AnimationsMode, QualityChoice } from '@/lib/settings/qualitySettings';

const QUALITY_OPTIONS: ReadonlyArray<{ value: QualityChoice; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

const ANIMATION_OPTIONS: ReadonlyArray<{ value: AnimationsMode; label: string }> = [
  { value: 'full', label: 'Full' },
  { value: 'reduced', label: 'Reduced' },
];

const LEVEL_LABEL = { low: 'Low', medium: 'Medium', high: 'High' } as const;

/**
 * The personal throw opt-out (D-20). Changing it tells the server and nobody
 * else: no toast, no confirmation (D-21).
 */
function ThrowOptOutSection() {
  const allowThrows = useThrowPrefs((s) => s.allowThrows);
  const setAllowThrows = useThrowPrefs((s) => s.setAllowThrows);
  const emit = useWebSocket((s) => s.emit);
  const labelId = useId();

  return (
    <SettingsSection title="Throwing">
      <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-xs leading-relaxed">
        <span id={labelId} className="min-w-0 flex-1">
          Let others throw things at me
        </span>
        <Switch
          aria-labelledby={labelId}
          checked={allowThrows}
          onCheckedChange={(checked) => {
            setAllowThrows(checked);
            emit('set_throw_preference', { allowThrows: checked });
          }}
          className="data-[state=checked]:bg-blue-600 data-[state=unchecked]:bg-[#4b5563] [&>span]:bg-white"
        />
        {/* The switch already reports its state; the word is for sighted players. */}
        <span aria-hidden="true" className="w-9 shrink-0 text-right">
          {allowThrows ? 'On' : 'Off'}
        </span>
      </label>
      <p className="text-xs leading-relaxed text-gray-400">{"You can still throw. Others aren't told."}</p>
    </SettingsSection>
  );
}

export function SettingsPopover({
  variant = 'full',
  trigger = 'button',
}: {
  variant?: 'full' | 'volumeOnly';
  /** 'hidden': no visible button; open it with useQuality.setSettingsOpen (phone menu). */
  trigger?: 'button' | 'hidden';
}) {
  const settingsOpen = useQuality((s) => s.settingsOpen);
  const setSettingsOpen = useQuality((s) => s.setSettingsOpen);
  const choice = useQuality((s) => s.choice);
  const effectiveLevel = useQuality((s) => s.effectiveLevel);
  const animations = useQuality((s) => s.animations);
  const setChoice = useQuality((s) => s.setChoice);
  const setAnimations = useQuality((s) => s.setAnimations);
  const masterVolume = useAudio((s) => s.masterVolume);
  const setMasterVolume = useAudio((s) => s.setMasterVolume);
  const silent = useAudio((s) => s.effectiveVolume() === 0);
  const [soundOpen, setSoundOpen] = useState(false);
  const inSimpleLobby = useGameState((s) => !!s.currentLobby && isSimpleMode(s.currentLobby));

  const volumeOnly = variant === 'volumeOnly';
  const hidden = trigger === 'hidden';
  // Focus the panel, not the first control: with the volume slider focused on
  // open, a stray arrow key (the game's movement keys) changed the saved volume.
  // Tab still reaches the slider, where the arrows adjust it as before.
  const focusPanel = (e: Event) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement | null)?.focus();
  };
  // Opened from state there is no button to go back to, so go back to whatever
  // had focus when the panel opened, never to the invisible placement element.
  const returnFocus = useReturnFocus({ onOpenAutoFocus: focusPanel });
  const volumePercent = Math.round(masterVolume * 100);

  const volume = (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span>
          Volume <span aria-hidden="true">{silent ? '🔇' : '🔊'}</span>
        </span>
        <span>{volumePercent}%</span>
      </div>
      <Slider
        thumbLabel="Master volume"
        thumbValueText={`${volumePercent} percent`}
        min={0}
        max={100}
        step={5}
        value={[volumePercent]}
        onValueChange={([v]) => setMasterVolume(v / 100)}
        className="py-3"
      />
    </div>
  );

  return (
    <Popover
      open={volumeOnly ? soundOpen : settingsOpen}
      onOpenChange={volumeOnly ? setSoundOpen : setSettingsOpen}
    >
      <PopoverTrigger asChild>
        {hidden ? (
          // Radix places the panel from its trigger, so one stays in the page.
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            data-testid="settings-anchor"
            className="pointer-events-none fixed m-0 h-px w-px border-0 p-0 opacity-0"
            style={{ top: 'var(--safe-top, 0px)', right: 'var(--safe-right, 0px)' }}
          />
        ) : volumeOnly ? (
          <RetroButton variant="secondary" size="sm" aria-label="Sound settings">
            {silent ? '🔇' : '🔊'}
          </RetroButton>
        ) : (
          <RetroButton variant="secondary" size="sm">
            ⚙️ Settings
          </RetroButton>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={8}
        collisionPadding={16}
        onOpenAutoFocus={hidden ? returnFocus.onOpenAutoFocus : focusPanel}
        onCloseAutoFocus={
          hidden
            ? (e) => {
                returnFocus.onCloseAutoFocus(e);
                e.preventDefault();
              }
            : undefined
        }
        tabIndex={-1}
        className={`flex flex-col overflow-hidden bg-[--jrpg-panel-bg] border-2 border-[--jrpg-panel-border] text-white rounded-md p-0 z-[110] outline-none ${
          volumeOnly ? 'w-64' : 'game-popover-sheet w-[640px] max-w-[calc(100vw-2rem)]'
        }`}
      >
        <div className="game-overlay-bar flex shrink-0 items-center justify-between gap-2 border-b-2 border-[--jrpg-panel-border] py-1 pl-4 pr-1">
          <h2 className="retro-text-glow-light text-sm">{volumeOnly ? 'Sound' : 'Settings'}</h2>
          <PopoverClose className={overlayCloseClass}>
            <X className="h-5 w-5" aria-hidden="true" />
            <span className="sr-only">Close</span>
          </PopoverClose>
        </div>

        {volumeOnly ? (
          <div className="p-4">{volume}</div>
        ) : (
          <div className={`${overlayBodyClass} grid content-start items-start gap-3 !p-3 sm:grid-cols-2 sm:!p-4`}>
            <div className="grid min-w-0 gap-3">
              <SettingsSection title="Sound">{volume}</SettingsSection>
              {inSimpleLobby && <ThrowOptOutSection />}
            </div>

            <SettingsSection title="Display">
              <div className="space-y-2">
                <div className="text-xs">Quality</div>
                <SegmentedControl
                  ariaLabel="Graphics quality"
                  columns={2}
                  value={choice}
                  onValueChange={setChoice}
                  options={QUALITY_OPTIONS}
                />
                {choice === 'auto' && (
                  <p className="text-xs leading-relaxed text-gray-400">
                    Auto is using {LEVEL_LABEL[effectiveLevel]} right now.
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <div className="text-xs">Animations</div>
                <SegmentedControl
                  ariaLabel="Animations"
                  value={animations}
                  onValueChange={setAnimations}
                  options={ANIMATION_OPTIONS}
                />
                <p className="text-xs leading-relaxed text-gray-400">
                  Reduced turns off afterimages, screen shake and extra effects.
                </p>
              </div>
            </SettingsSection>

            <BossMusicSection className="sm:col-span-2" onPlayed={() => setSettingsOpen(false)} />
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
