// Server-side meta tag injection for social media crawlers
// Injects Open Graph and Twitter Card meta tags into index.html

const SITE_NAME = 'Scrum Monsters';
const SITE_URL = process.env.SITE_URL || 'https://scrummonsters.com';
const DEFAULT_OG_IMAGE = `${SITE_URL}/og-main-v2.jpg`;
const DEFAULT_OG_IMAGE_ALT =
  'Scrum Monsters: a barbarian, a wizard and a knight face the fire-breathing Deadline Dragon.';

// HTML-attribute escape for user-controlled values flowing into the
// SSR'd <head>. The injectMetaTags caller passes req.originalUrl-derived
// paths into <meta og:url> and <link rel="canonical"> — without escaping,
// a path like /"><script>alert(1)</script> would break out of the
// attribute and inject JS. CodeQL js/reflected-xss.
function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface MetaConfig {
  title: string;
  description: string;
  ogType?: string;
  ogImage?: string;
  ogImageAlt?: string;
}

// Mirror of client-side META_CONFIG -- keep in sync with client/src/components/seo/metaConfig.ts
const ROUTE_META: Record<string, MetaConfig> = {
  '/': {
    title: 'Scrum Monsters: Planning Poker with Boss Battles',
    description: 'Real-time multiplayer scrum poker estimation with JRPG-style boss battles. Turn sprint planning into an epic adventure!',
  },
  '/about': {
    title: 'About Scrum Monsters - The Story Behind the Quest',
    description: 'Learn how Scrum Monsters transforms boring sprint planning into exciting JRPG boss battles. Meet the vision behind the game.',
  },
  '/features': {
    title: 'Features - Scrum Monsters Game Mechanics & Tools',
    description: 'Explore Scrum Monsters features: real-time voting, boss battles, team competitions, class abilities, and more. Everything you need for engaging sprint planning.',
  },
  '/pricing': {
    title: 'Pricing - Scrum Monsters Plans & Options',
    description: 'Scrum Monsters pricing and plans. Free to play with optional features for teams who want more from their estimation sessions.',
  },
  '/support': {
    title: 'Support - Scrum Monsters Help & Contact',
    description: 'Get help with Scrum Monsters. Find answers to common questions, report issues, or reach out to the development team.',
  },
  '/play': {
    title: 'Play Scrum Monsters - Start Your Quest',
    description: 'Create or join a Scrum Monsters lobby. Start estimating story points in epic JRPG style.',
  },
};

// One card for every invite, whatever the code or room: it must not show which
// games exist, or anything about them. So nothing here comes from the address.
const INVITE_META: MetaConfig = {
  title: 'Your party needs you!',
  description: "Join your team's planning poker game on Scrum Monsters. No account needed.",
  ogImage: `${SITE_URL}/og-invite-v1.jpg`,
  ogImageAlt: 'Your party needs you: four heroes and one glowing empty spot in front of the Deadline Dragon.',
};

function getMetaForPath(path: string): MetaConfig {
  // Exact match first
  if (ROUTE_META[path]) return ROUTE_META[path];

  if (/^\/(join|game|room)\//i.test(path)) return INVITE_META;

  // Default fallback
  return ROUTE_META['/'];
}

export function injectMetaTags(html: string, requestPath: string): string {
  const meta = getMetaForPath(requestPath);
  // requestPath comes from req.originalUrl, so it must be escaped before it lands
  // in content="…"/href="…", or `/game/"><script>…` breaks out of the attribute.
  // CodeQL js/reflected-xss. The fixed texts are escaped too.
  // On invites og:url stays the link itself, code included: apps may open og:url
  // when the card is clicked, so any other address would lose the invite.
  const safePath = escapeHtmlAttr(requestPath === '/' ? '' : requestPath);
  const canonicalUrl = `${SITE_URL}${safePath}`;
  const title = escapeHtmlAttr(meta.title);
  const description = escapeHtmlAttr(meta.description);
  const ogType = escapeHtmlAttr(meta.ogType || 'website');
  const ogImage = escapeHtmlAttr(meta.ogImage || DEFAULT_OG_IMAGE);
  const ogImageAlt = escapeHtmlAttr(meta.ogImageAlt || DEFAULT_OG_IMAGE_ALT);

  const metaTags = `
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <meta property="og:type" content="${ogType}" />
    <meta property="og:site_name" content="${SITE_NAME}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:image" content="${ogImage}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:alt" content="${ogImageAlt}" />
    <meta property="og:url" content="${canonicalUrl}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${ogImage}" />
    <meta name="twitter:image:alt" content="${ogImageAlt}" />
    <link rel="canonical" href="${canonicalUrl}" />`;

  // Inject before </head> in the HTML template
  // Remove any existing <title> tag to prevent duplicates
  let processed = html.replace(/<title>.*?<\/title>/i, '');
  // Remove any existing meta description to prevent duplicates
  processed = processed.replace(/<meta\s+name="description"[^>]*>/i, '');
  // Inject new meta tags before </head>. A function, because in a replacement
  // string `$&` from the address would copy page text into the tags.
  processed = processed.replace('</head>', () => `${metaTags}\n  </head>`);

  return processed;
}
