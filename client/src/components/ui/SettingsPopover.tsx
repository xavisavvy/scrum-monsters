import { useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { RetroButton } from '@/components/ui/retro-button';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Slider } from '@/components/ui/slider';
import { BossMusicSection } from '@/components/ui/BossMusicSection';
import { useCanPerform } from '@/lib/permissions';
import { useAudio } from '@/lib/stores/useAudio';
import { useQuality } from '@/lib/settings/qualitySettings';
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
