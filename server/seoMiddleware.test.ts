/* global DOMParser */
import fs from "fs";
import path from "path";
import { describe, it, expect } from "vitest";
import { injectMetaTags } from "./seoMiddleware";
import { META_CONFIG, getGameMeta, DEFAULT_OG_IMAGE, DEFAULT_OG_IMAGE_ALT } from "../client/src/components/seo/metaConfig";

const TEMPLATE = "<html><head><title>x</title></head><body></body></html>";
const SITE = "https://scrummonsters.com";

function tagsFor(requestPath: string): Record<string, string> {
  const doc = new DOMParser().parseFromString(injectMetaTags(TEMPLATE, requestPath), "text/html");
  const tags: Record<string, string> = { title: doc.title };
  for (const meta of doc.querySelectorAll("meta")) {
    tags[meta.getAttribute("property") ?? meta.getAttribute("name")!] = meta.getAttribute("content")!;
  }
  tags.canonical = doc.querySelector('link[rel="canonical"]')!.getAttribute("href")!;
  return tags;
}

function withoutAddress(requestPath: string) {
  const { "og:url": _url, canonical: _canonical, ...rest } = tagsFor(requestPath);
  return rest;
}

/** Width and height from a JPEG's start-of-frame marker. */
function jpegSize(file: Buffer) {
  expect(file.readUInt16BE(0)).toBe(0xffd8);
  for (let at = 2; at < file.length; at += 2 + file.readUInt16BE(at + 2)) {
    const marker = file.readUInt16BE(at);
    if (marker === 0xffc0 || marker === 0xffc2) {
      return { height: file.readUInt16BE(at + 5), width: file.readUInt16BE(at + 7) };
    }
  }
  throw new Error("no start-of-frame marker");
}

describe("injectMetaTags escaping", () => {
  it.each(['/game/"><script>alert(1)</script>', "/game/<img src=x onerror=alert(1)>", "/room/\"'><b>"])(
    "keeps %s inside og:url and canonical",
    (evil) => {
      const out = injectMetaTags(TEMPLATE, evil);
      expect(out).not.toContain(evil.slice("/game/".length));
      expect(tagsFor(evil)["og:url"]).toBe(SITE + evil);
      expect(tagsFor(evil).canonical).toBe(SITE + evil);
    },
  );

  it.each(["/join/$&", "/join/$`", "/join/$'"])("writes %s as it is and copies nothing from the page", (requestPath) => {
    expect(tagsFor(requestPath)["og:url"]).toBe(SITE + requestPath);
    expect(injectMetaTags(TEMPLATE, requestPath).match(/<head>/g)).toHaveLength(1);
    expect(injectMetaTags(TEMPLATE, requestPath).match(/<\/head>/g)).toHaveLength(1);
  });
});

describe("page cards", () => {
  it("gives the home page its title, picture and address", () => {
    expect(tagsFor("/")).toMatchObject({
      title: "Scrum Monsters: Planning Poker with Boss Battles",
      "og:title": "Scrum Monsters: Planning Poker with Boss Battles",
      "og:image": `${SITE}/og-main-v2.jpg`,
      "og:image:width": "1200",
      "og:image:height": "630",
      "og:image:type": "image/jpeg",
      "twitter:card": "summary_large_image",
      "og:url": SITE,
      canonical: SITE,
    });
  });

  it.each(["/joint", "/games/x", "/no-such-page"])("gives %s the default card, not the invitation", (requestPath) => {
    expect(withoutAddress(requestPath)).toEqual(withoutAddress("/"));
  });

  it.each(Object.values(META_CONFIG))("matches the client's copy for $canonicalPath", (meta) => {
    expect(tagsFor(meta.canonicalPath!)).toMatchObject({
      title: meta.title,
      description: meta.description,
      "og:image": meta.ogImage ?? DEFAULT_OG_IMAGE,
      "og:image:alt": meta.ogImageAlt ?? DEFAULT_OG_IMAGE_ALT,
    });
  });
});

it.each(["/", "/about", "/join/ABC123"])("repeats the title, description and picture of %s in every tag", (requestPath) => {
  const tags = tagsFor(requestPath);
  expect(tags.description).not.toBe("");
  for (const kind of ["og", "twitter"]) {
    expect(tags[`${kind}:title`]).toBe(tags.title);
    expect(tags[`${kind}:description`]).toBe(tags.description);
    expect(tags[`${kind}:image`]).toBe(tags["og:image"]);
    expect(tags[`${kind}:image:alt`]).toBe(tags["og:image:alt"]);
  }
});

describe("invite cards", () => {
  it("says only that the party needs you", () => {
    expect(tagsFor("/join/ABC123")).toMatchObject({
      title: "Your party needs you!",
      description: "Join your team's planning poker game on Scrum Monsters. No account needed.",
      "og:image": `${SITE}/og-invite-v1.jpg`,
      "og:url": `${SITE}/join/ABC123`,
    });
  });

  it.each([
    "/join/ZZZZZZ", "/join/not-a-code", "/join/ABC123.", "/game/ABC123", "/room/daily-standup", "/Room/Daily-Standup",
  ])("is the same for %s, and names no code or room", (requestPath) => {
    expect(withoutAddress(requestPath)).toEqual(withoutAddress("/join/ABC123"));
    expect(JSON.stringify(withoutAddress(requestPath)).toLowerCase()).not.toMatch(/abc123|zzzzzz|not-a-code|daily/);
  });

  it("matches the client's copy", () => {
    const meta = getGameMeta();
    expect(tagsFor("/join/ABC123")).toMatchObject({
      title: meta.title,
      description: meta.description,
      "og:image": meta.ogImage,
      "og:image:alt": meta.ogImageAlt,
    });
  });
});

describe("preview pictures", () => {
  // WhatsApp documents 600 KB, but people report previews failing above about 300 KB.
  it.each(["og-main-v2.jpg", "og-invite-v1.jpg"])("%s is 1200x630 and light enough for every app", (name) => {
    const file = fs.readFileSync(path.resolve(import.meta.dirname, "../client/public", name));
    expect(jpegSize(file)).toEqual({ width: 1200, height: 630 });
    expect(file.length).toBeLessThan(300_000);
  });
});
