import type { Browser, BrowserContext, Page } from "@playwright/test";
import type { PhoneSize } from "./layout-checks";
import { seedName, seedTutorialSeen } from "./solo-battle";

/**
 * Phone browser helpers.
 *
 * Rule for every phone spec of Phase 66: reach a screen through confirmAvatar
 * (lobby-flow.ts) and openLobbyTab, never by your own clicks on a class card or
 * a lobby tab. A change to the avatar screen or the lobby then needs one helper
 * edit.
 */

export type Notch = PhoneSize["notch"];
export type LobbyTab = "Party" | "Tickets" | "Invite" | "Tavern";

/** --safe-top, --safe-right, --safe-bottom, --safe-left */
const INSETS: Record<Notch, [number, number, number, number]> = {
  upright: [47, 0, 34, 0],
  sideways: [0, 47, 21, 47],
  none: [0, 0, 0, 0],
};

const notchCss = (notch: Notch) => {
  const [top, right, bottom, left] = INSETS[notch];
  return `:root { --safe-top: ${top}px !important; --safe-right: ${right}px !important; --safe-bottom: ${bottom}px !important; --safe-left: ${left}px !important; }`;
};

/** Puts the one notch style tag in the page, replacing its text if it is there. */
function writeNotch(css: string) {
  const put = () => {
    let tag = document.getElementById("e2e-notch");
    if (!tag) {
      tag = document.createElement("style");
      tag.id = "e2e-notch";
      document.head.appendChild(tag);
    }
    tag.textContent = css;
  };
  window.sessionStorage.setItem("e2e-notch", css);
  if (document.head) put();
  else document.addEventListener("DOMContentLoaded", put);
}

/** Stands in for a notched phone. Headless browsers report no safe areas. */
export async function setNotch(page: Page, notch: Notch): Promise<void> {
  await page.evaluate(writeNotch, notchCss(notch));
}

/** Turns or resizes the phone: viewport and notch together. */
export async function resizePhone(page: Page, size: PhoneSize): Promise<void> {
  await page.setViewportSize({ width: size.width, height: size.height });
  await setNotch(page, size.notch);
}

export interface PhoneOptions {
  /** Saved player name. */
  name?: string;
  /** Set false to leave out the phone preview flag. */
  preview?: boolean;
  reducedMotion?: "reduce" | "no-preference";
  baseURL?: string;
}

export interface PhonePage {
  context: BrowserContext;
  page: Page;
  /** Names of the socket events the browser sent, in order. */
  sent: string[];
  close: () => Promise<void>;
}

/** A fresh touch phone at `size`, past the name prompt and the tutorial. Not yet on any page. */
export async function openPhonePage(browser: Browser, size: PhoneSize, options: PhoneOptions = {}): Promise<PhonePage> {
  const context = await browser.newContext({
    baseURL: options.baseURL ?? (process.env.BASE_URL || "http://localhost:5000"),
    viewport: { width: size.width, height: size.height },
    hasTouch: true,
    isMobile: true,
    reducedMotion: options.reducedMotion ?? "reduce",
  });
  const page = await context.newPage();
  const sent: string[] = [];
  page.on("websocket", (ws) =>
    ws.on("framesent", (f) => {
      const event = /^42\["([^"]+)"/.exec(String(f.payload))?.[1];
      if (event) sent.push(event);
    }),
  );
  await seedTutorialSeen(page);
  await seedName(page, options.name ?? "Host");
  if (options.preview ?? true) {
    // Read in development builds only, until the phone battle and lobby are switched on.
    await page.addInitScript(() => window.localStorage.setItem("scrum-monsters-phone-preview", "1"));
  }
  // A reload drops the style tag, so every load puts back the notch last set.
  await page.addInitScript(
    `(${writeNotch.toString()})(window.sessionStorage.getItem("e2e-notch") ?? ${JSON.stringify(notchCss(size.notch))});`,
  );
  return { context, page, sent, close: () => context.close() };
}

/**
 * Opens a lobby tab where the lobby has tabs, and does nothing where it has
 * none. Call it once the lobby is on screen.
 */
export async function openLobbyTab(page: Page, name: LobbyTab): Promise<void> {
  const tab = page.getByRole("tab", { name: new RegExp(`^${name}`, "i") });
  if (await tab.count()) await tab.first().click();
}
