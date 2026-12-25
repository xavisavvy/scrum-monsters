import { describe, it, expect, afterEach, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { BOSS_SPRITES, type BossType } from '@shared/bossTypes';
import { BOSS_ASSETS, getBossImage, getDefeatImage, getLairBackground } from './bossAssets';

const PUBLIC_DIR = join(__dirname, '../../public');

// A literal list, not the map's keys: a boss whose art is still being made
// must not fail here. Add it when its files are committed.
const BOSSES_WITH_ART: BossType[] = [
  'bug-hydra',
  'sprint-demon',
  'deadline-dragon',
  'tech-debt-golem',
  'scope-creep-beast',
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('boss art files', () => {
  it.each(BOSSES_WITH_ART)('%s has its image and lair under client/public', (type) => {
    const { image, lair } = BOSS_ASSETS[type];
    expect(existsSync(join(PUBLIC_DIR, image))).toBe(true);
    expect(existsSync(join(PUBLIC_DIR, lair))).toBe(true);
  });
});

describe('boss art lookups', () => {
  it.each(BOSSES_WITH_ART)('%s resolves from its wire sprite', (type) => {
    const sprite = BOSS_SPRITES[type];
    expect(getBossImage(sprite)).toBe(BOSS_ASSETS[type].image);
    expect(getLairBackground(sprite)).toBe(BOSS_ASSETS[type].lair);
    expect(getDefeatImage(sprite)).toBe(BOSS_ASSETS[type].image);
  });

  it.each(['unknown.png', '__proto__', 'constructor'])('%s gets the fallbacks', (sprite) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(getBossImage(sprite)).toBe('/images/bosses/bug-hydra.png');
    expect(getLairBackground(sprite)).toBe('/images/lairs/cave-lair.png');
    expect(getDefeatImage(sprite)).toBe('/images/defeat.png');
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
