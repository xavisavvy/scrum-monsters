import type { AvatarClass } from '@/lib/gameTypes';

const PROJECTILE_EMOJIS: Record<AvatarClass, string> = {
  ranger: '🏹',
  rogue: '🔪',
  bard: '🎵',
  sorcerer: '🔥',
  wizard: '⚡',
  warrior: '⚔️',
  paladin: '✨',
  cleric: '💫',
  oathbreaker: '🖤',
  monk: '👊',
  artificer: '⚙️',
};

export function getProjectileEmoji(avatarClass: AvatarClass): string {
  return PROJECTILE_EMOJIS[avatarClass];
}
