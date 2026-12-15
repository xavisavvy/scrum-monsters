import { useEffect } from 'react';
import { toast } from 'sonner';
import { useQuality, type QualityLevel } from './qualitySettings';
import { classifyRenderer, guessAutoLevel, probeRenderer } from './gpuProbe';
import { createFpsSampler } from './fpsSampler';

/** Levels already announced this session, so each step shows one note. */
const announcedLevels = new Set<QualityLevel>();

export function resetQualityRuntimeForTests(): void {
  announcedLevels.clear();
}

const LEVEL_LABEL: Record<QualityLevel, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

interface QualityRuntimeProps {
  probe?: () => string | null;
  createSampler?: typeof createFpsSampler;
}

export function QualityRuntime({ probe, createSampler }: QualityRuntimeProps = {}) {
  const choice = useQuality((s) => s.choice);
  const animations = useQuality((s) => s.animations);

  // Auto's first guess, once per page load.
  useEffect(() => {
    const state = useQuality.getState();
    if (state.choice !== 'auto' || state.autoGuessApplied) return;
    if (!probe && import.meta.env.MODE === 'test') return;
    const renderer = (probe ?? probeRenderer)();
    const nav = navigator as Navigator & { deviceMemory?: number };
    state.applyAutoGuess(
      guessAutoLevel({
        gpuClass: classifyRenderer(renderer),
        hardwareConcurrency: nav.hardwareConcurrency,
        deviceMemory: nav.deviceMemory,
      }),
    );
  }, [probe]);

  // Sustained low FPS steps Auto down, never up.
  useEffect(() => {
    if (choice !== 'auto') return;
    const make = createSampler ?? createFpsSampler;
    const sampler = make({
      onSustainedLow: () => {
        const level = useQuality.getState().stepDownAuto();
        if (!level || announcedLevels.has(level)) return;
        announcedLevels.add(level);
        toast('Quality lowered to keep the game smooth', {
          description: `Auto switched to ${LEVEL_LABEL[level]}. You can change this in Settings.`,
          duration: 6000,
          action: {
            label: 'Open Settings',
            onClick: () => useQuality.getState().setSettingsOpen(true),
          },
        });
      },
    });
    sampler.start();
    return () => sampler.stop();
  }, [choice, createSampler]);

  // Mirror animations mode onto the document for CSS.
  useEffect(() => {
    document.documentElement.dataset.animations = animations;
  }, [animations]);

  return null;
}
