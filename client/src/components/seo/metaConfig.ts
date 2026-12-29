export const SITE_NAME = 'Scrum Monsters';
export const SITE_URL = 'https://scrummonsters.com'; // Production URL, used for OG tags
export const DEFAULT_OG_IMAGE = `${SITE_URL}/og-main-v2.jpg`;
export const DEFAULT_OG_IMAGE_ALT =
  'Scrum Monsters: a barbarian, a wizard and a knight face the fire-breathing Deadline Dragon.';

export interface PageMeta {
  title: string;
  description: string;
  ogType?: string; // defaults to 'website'
  ogImage?: string; // defaults to DEFAULT_OG_IMAGE
  ogImageAlt?: string; // defaults to DEFAULT_OG_IMAGE_ALT
  canonicalPath?: string; // path portion for og:url; without it there is no og:url
  twitterCard?: 'summary' | 'summary_large_image'; // defaults to 'summary_large_image'
}

// Mirror of server/seoMiddleware.ts, which link previews read. A test there compares the two.
export const META_CONFIG: Record<string, PageMeta> = {
  landing: {
    title: 'Scrum Monsters: Planning Poker with Boss Battles',
    description: 'Real-time multiplayer scrum poker estimation with JRPG-style boss battles. Turn sprint planning into an epic adventure!',
    canonicalPath: '/',
  },
  about: {
    title: 'About Scrum Monsters - The Story Behind the Quest',
    description: 'Learn how Scrum Monsters transforms boring sprint planning into exciting JRPG boss battles. Meet the vision behind the game.',
    canonicalPath: '/about',
  },
  features: {
    title: 'Features - Scrum Monsters Game Mechanics & Tools',
    description: 'Explore Scrum Monsters features: real-time voting, boss battles, team competitions, class abilities, and more. Everything you need for engaging sprint planning.',
    canonicalPath: '/features',
  },
  pricing: {
    title: 'Pricing - Scrum Monsters Plans & Options',
    description: 'Scrum Monsters pricing and plans. Free to play with optional features for teams who want more from their estimation sessions.',
    canonicalPath: '/pricing',
  },
  support: {
    title: 'Support - Scrum Monsters Help & Contact',
    description: 'Get help with Scrum Monsters. Find answers to common questions, report issues, or reach out to the development team.',
    canonicalPath: '/support',
  },
  play: {
    title: 'Play Scrum Monsters - Start Your Quest',
    description: 'Create or join a Scrum Monsters lobby. Start estimating story points in epic JRPG style.',
    canonicalPath: '/play',
  },
};

/** `lobbyName` is only known to players in the lobby, so a link preview never shows it. */
export function getGameMeta(lobbyName?: string): PageMeta {
  return {
    title: lobbyName ? `${lobbyName} - Scrum Monsters Battle` : 'Your party needs you!',
    description: "Join your team's planning poker game on Scrum Monsters. No account needed.",
    ogImage: `${SITE_URL}/og-invite-v1.jpg`,
    ogImageAlt: 'Your party needs you: four heroes and one glowing empty spot in front of the Deadline Dragon.',
  };
}
