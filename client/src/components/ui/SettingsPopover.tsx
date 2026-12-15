import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { RetroButton } from '@/components/ui/retro-button';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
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

  return (
    <Popover open={settingsOpen} onOpenChange={setSettingsOpen}>
      <PopoverTrigger asChild>
        <RetroButton variant="secondary" size="sm">
          ⚙️ Settings
        </RetroButton>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={8}
        collisionPadding={16}
        className={`w-60 max-w-[calc(100vw-32px)] max-h-[calc(100dvh-128px)] overflow-y-auto bg-[--jrpg-panel-bg] border-2 border-[--jrpg-panel-border] text-white rounded-md p-4 space-y-4 z-[110]${
          animations === 'reduced' ? ' data-[state=open]:animate-none' : ''
        }`}
      >
        <div className="text-sm font-bold">Settings</div>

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
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
