import { cleanup, render, waitFor } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';
import { afterEach, describe, expect, it } from 'vitest';
import { PageMeta } from './PageMeta';
import { META_CONFIG, SITE_URL, getGameMeta, type PageMeta as Meta } from './metaConfig';

const content = (key: string) =>
  document.head.querySelector(`meta[property="${key}"], meta[name="${key}"]`)?.getAttribute('content');

async function show(meta: Meta) {
  render(<HelmetProvider><PageMeta meta={meta} /></HelmetProvider>);
  await waitFor(() => expect(content('og:title')).toBe(meta.title));
}

afterEach(() => {
  cleanup();
  document.head.innerHTML = '';
});

describe('PageMeta', () => {
  it('renders the picture tags and the address of a page', async () => {
    await show(META_CONFIG.about);

    expect(content('og:image')).toBe(`${SITE_URL}/og-main-v2.jpg`);
    expect(content('og:image:width')).toBe('1200');
    expect(content('og:image:height')).toBe('630');
    expect(content('og:image:type')).toBe('image/jpeg');
    expect(content('og:image:alt')).toBe(content('twitter:image:alt'));
    expect(content('og:image:alt')).toContain('Deadline Dragon');
    expect(content('og:url')).toBe(`${SITE_URL}/about`);
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(`${SITE_URL}/about`);
  });

  it('gives a game page the invite picture and no address', async () => {
    await show(getGameMeta());

    expect(content('og:image')).toBe(`${SITE_URL}/og-invite-v1.jpg`);
    expect(content('og:url')).toBeUndefined();
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
  });
});

describe('getGameMeta', () => {
  it('invites a visitor who is not in the lobby', () => {
    expect(getGameMeta().title).toBe('Your party needs you!');
  });

  it("puts the lobby's name in the tab of a player who is in it", () => {
    expect(getGameMeta('Team Rocket')).toEqual({ ...getGameMeta(), title: 'Team Rocket - Scrum Monsters Battle' });
  });
});
