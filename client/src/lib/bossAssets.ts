/**
 * All boss art on the client. Keyed by BossType, so a boss without an image or
 * a lair fails `npm run check` (Phase 59 D-20, D-23).
 *
 * The sprite string comes from the wire: the lookups only ever return a mapped
 * path or their fallback, never the string itself (T-55-04, T-59-41).
 */

import { bossTypeFromSprite, type BossType } from '@shared/bossTypes';

interface BossArt {
  image: string;
  lair: string;
  /** The face is at the top of the picture: the battle moves it down, clear of the boss card. */
  headAtTop?: boolean;
}

export const BOSS_ASSETS: Record<BossType, BossArt> = {
  'bug-hydra': {
    image: '/images/bosses/bug-hydra.png',
    lair: '/images/lairs/cave-lair.png',
  },
  'sprint-demon': {
    image: '/images/bosses/sprint-demon.png',
    lair: '/images/lairs/volcano-lair.png',
  },
  'deadline-dragon': {
    image: '/images/bosses/deadline-dragon.png',
    lair: '/images/lairs/clocktower-lair.png',
  },
  'tech-debt-golem': {
    image: '/images/bosses/technical-debt-golem.png',
    lair: '/images/lairs/golem_temple-lair.png',
  },
  'scope-creep-beast': {
    image: '/images/bosses/scope-creep-beast.png',
    lair: '/images/lairs/void-lair.png',
  },
  'heisenbug': {
    image: '/images/bosses/heisenbug.png',
    lair: '/images/lairs/test-lab-lair.png',
  },
  'meeting-lich': {
    image: '/images/bosses/meeting-lich.png',
    lair: '/images/lairs/boardroom-lair.png',
    headAtTop: true,
  },
};

const DEFEAT_FALLBACK = '/images/defeat.png';

function findBossArt(sprite?: string): BossArt | null {
  const type = bossTypeFromSprite(sprite);
  return type ? BOSS_ASSETS[type] : null;
}

export function getBossImage(sprite: string): string {
  const art = findBossArt(sprite);
  if (!art) {
    console.warn(`Unknown boss sprite: ${sprite}, falling back to Bug Hydra`);
    return BOSS_ASSETS['bug-hydra'].image;
  }
  return art.image;
}

export function hasHeadAtTop(sprite: string): boolean {
  return findBossArt(sprite)?.headAtTop ?? false;
}

export function getLairBackground(sprite: string): string {
  const art = findBossArt(sprite);
  if (!art) {
    console.warn(`Unknown lair background for sprite: ${sprite}, falling back to Bug Hydra lair`);
    return BOSS_ASSETS['bug-hydra'].lair;
  }
  return art.lair;
}

/** Starts fetching a boss's art (1 to 3 MB a file) before it is needed. Unknown sprites fetch nothing. */
export function preloadBossArt(sprite?: string): void {
  const art = findBossArt(sprite);
  if (!art) return;
  for (const src of [art.image, art.lair]) new Image().src = src;
}

export function getDefeatImage(sprite?: string): string {
  return findBossArt(sprite)?.image ?? DEFEAT_FALLBACK;
}
