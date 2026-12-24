import { useId, useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { RetroButton } from '@/components/ui/retro-button';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { BossMusicSection } from '@/components/ui/BossMusicSection';
import { useCanPerform } from '@/lib/permissions';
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
    <section className="space-y-1">
      <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-xs">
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
      <p className="text-xs text-gray-400">{"You can still throw. Others aren't told."}</p>
    </section>
  );
}

export function SettingsPopover({ variant = 'full' }: { variant?: 'full' | 'volumeOnly' }) {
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
  const canPlayMusic = useCanPerform('youtube');
  const inSimpleLobby = useGameState((s) => !!s.currentLobby && isSimpleMode(s.currentLobby));

  const volumeOnly = variant === 'volumeOnly';
  const volumePercent = Math.round(masterVolume * 100);

  return (
    <Popover
      open={volumeOnly ? soundOpen : settingsOpen}
      onOpenChange={volumeOnly ? setSoundOpen : setSettingsOpen}
    >
      <PopoverTrigger asChild>
        {volumeOnly ? (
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
        // Focus the panel, not the first control: with the volume slider focused on
        // open, a stray arrow key (the game's movement keys) changed the saved volume.
        // Tab still reaches the slider, where the arrows adjust it as before.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus();
        }}
        tabIndex={-1}
        className={`${!volumeOnly && canPlayMusic ? 'w-72' : 'w-60'} max-w-[calc(100vw-32px)] max-h-[calc(100dvh-128px)] overflow-y-auto bg-[--jrpg-panel-bg] border-2 border-[--jrpg-panel-border] text-white rounded-md p-4 space-y-3 z-[110] outline-none${
          animations === 'reduced' ? ' data-[state=open]:animate-none' : ''
        }`}
      >
        <div className="text-sm font-bold">{volumeOnly ? 'Sound' : 'Settings'}</div>

        <section className="space-y-2">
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
        </section>

        {variant === 'full' && inSimpleLobby && <ThrowOptOutSection />}

        {variant === 'full' && (
          <>
            <section className="space-y-2">
              <div className="text-xs">Quality</div>
              <SegmentedControl
                ariaLabel="Graphics quality"
                columns={2}
                value={choice}
                onValueChange={setChoice}
                options={QUALITY_OPTIONS}
              />
              {choice === 'auto' && (
                <p className="text-xs text-gray-400">
                  Auto is using {LEVEL_LABEL[effectiveLevel]} right now.
                </p>
              )}
            </section>

            <section className="space-y-2">
              <div className="text-xs">Animations</div>
              <SegmentedControl
                ariaLabel="Animations"
                value={animations}
                onValueChange={setAnimations}
                options={ANIMATION_OPTIONS}
              />
              <p className="text-xs text-gray-400">
                Reduced turns off afterimages, screen shake and extra effects.
              </p>
            </section>

            <BossMusicSection onPlayed={() => setSettingsOpen(false)} />
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
