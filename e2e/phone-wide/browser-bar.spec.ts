/* global CSSRuleList, CSSGroupingRule, CSSStyleRule */
import { expect, test, type Page } from "@playwright/test";
import { PHONE_SIZES } from "../helpers/layout-checks";
import { openPhonePage } from "../helpers/phone";
import { beginBattle, createPhoneLobby } from "../helpers/phone-battle";
import { voteAndAdvance } from "../helpers/solo-battle";

// A phone's address bar makes 100vh taller than what you see (100dvh). Playwright
// has no address bar, so both are equal there and a screen that slides under the
// bar looks fine. This makes every 100vh 56px taller, as on a real phone.
// Local only: node scripts/e2e/phone-wide.mjs browser-bar
test.skip(!process.env.E2E_PHONE_WIDE);

async function addBrowserBar(page: Page): Promise<void> {
  await page.evaluate(() => {
    const visit = (rules: CSSRuleList) => {
      for (const rule of rules) {
        if ("cssRules" in rule) visit((rule as CSSGroupingRule).cssRules);
        const style = (rule as CSSStyleRule).style;
        if (!style) continue;
        for (const name of [...style]) {
          const value = style.getPropertyValue(name);
          if (!/\b100vh\b/.test(value) || value.includes("56px")) continue;
          style.setProperty(name, value.replace(/\b100vh\b/g, "(100vh + 56px)").replace(/^\((.*)\)$/, "calc($1)"), style.getPropertyPriority(name));
        }
      }
    };
    for (const sheet of document.styleSheets) {
      try {
        visit(sheet.cssRules);
      } catch {
        // Another site's sheet.
      }
    }
  });
}

/** How far a finger or the keyboard can slide the page. */
async function slide(page: Page): Promise<number> {
  return page.evaluate(() => {
    window.scrollTo({ top: 500, behavior: "instant" });
    const y = window.scrollY;
    window.scrollTo({ top: 0, behavior: "instant" });
    return y;
  });
}

async function staysPut(page: Page, screen: string): Promise<void> {
  await addBrowserBar(page);
  expect.soft(await slide(page), `${screen} slides up under the address bar`).toBe(0);
}

test("no phone screen slides up under the address bar", async ({ browser }) => {
  test.setTimeout(150_000);
  const phone = await openPhonePage(browser, PHONE_SIZES[0]);
  const { page } = phone;
  try {
    // The trick works: a page that is 100vh tall does slide.
    await page.setContent('<meta name="viewport" content="width=device-width"><style>body { margin: 0; min-height: 100vh; }</style>');
    await addBrowserBar(page);
    expect(await slide(page)).toBe(56);

    await createPhoneLobby(page);
    await staysPut(page, "lobby");
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("button", { name: "Change character" }).click();
    await expect(page.getByTestId("avatar-grid")).toBeVisible();
    await staysPut(page, "character");
    await page.getByRole("button", { name: "Cancel" }).click();
    await beginBattle(page, ["TEST-1", "TEST-2"]);
    await staysPut(page, "battle");
    await voteAndAdvance(page);
    await expect(page.getByTestId("ticket-complete-screen")).toBeVisible({ timeout: 20_000 });
    await staysPut(page, "results");
  } finally {
    await phone.close();
  }
});
