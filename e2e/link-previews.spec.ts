import { test, expect, type Page } from "@playwright/test";
import { confirmAvatar, openCreateLobbyForm, openPlayScreen, submitCreateLobby } from "./helpers/lobby-flow";
import { seedTutorialSeen } from "./helpers/solo-battle";

/** What links to the site show in chat apps, and where they take people. */

const INVITE = "Your party needs you!";
const HOME = "Scrum Monsters: Planning Poker with Boss Battles";

const at = (page: Page) => {
  const url = new URL(page.url());
  return url.pathname + url.search;
};

test("links answer with their own card, without a redirect", async ({ request }) => {
  const card = async (path: string) => {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(200);
    const html = await res.text();
    return {
      title: /<title>(.*?)<\/title>/.exec(html)?.[1],
      image: /property="og:image" content="(.*?)"/.exec(html)![1],
    };
  };

  const invite = await card("/join/ABC123");
  expect(invite.title).toBe(INVITE);
  for (const path of ["/join/ABC123.", "/room/daily-standup", "/game/ABC123"]) {
    expect(await card(path), path).toEqual(invite);
  }
  const home = await card("/");
  expect(home.title).toBe(HOME);

  for (const { image } of [invite, home]) {
    const res = await request.get(new URL(image).pathname);
    expect(res.status(), image).toBe(200);
    expect(res.headers()["content-type"]).toBe("image/jpeg");
  }
});

for (const [link, end] of [
  ["/join/ABC123", "/play?join=ABC123"],
  ["/join/abc123", "/play?join=ABC123"],
  ["/game/ABC123", "/play?join=ABC123"],
  ["/?join=abc123", "/play?join=ABC123"],
  ["/join/ABC123.", "/?error=invalid-invite"],
  ["/join/toolong1", "/?error=invalid-invite"],
  ["/join/AB-123", "/?error=invalid-invite"],
  ["/game/ABC123.", "/?error=invalid-room-id"],
  ["/game/DAILY-STANDUP", "/room/daily-standup"],
  ["/room/daily-standup", "/room/daily-standup"],
  ["/room/Daily-Standup", "/room/daily-standup"],
  ["/?room=daily-standup", "/room/daily-standup"],
  ["/room/ab", "/?error=invalid-room-id"],
  ["/room/daily_standup", "/?error=invalid-room-id"],
  ["/room/daily-standup.", "/?error=invalid-room-id"],
]) {
  test(`${link} ends on ${end}, and Back leaves`, async ({ page }) => {
    // Plain JSON, so it can't be mistaken for a page of the app.
    await page.goto("/api/health");
    await page.goto(link);
    await expect.poll(() => at(page)).toBe(end);
    await page.waitForLoadState("load");

    await page.goBack();
    await expect.poll(() => at(page)).toBe("/api/health");
    await page.waitForTimeout(1000);
    expect(at(page)).toBe("/api/health");
  });
}

/** Everything the page sends over its socket, on either transport. */
function collectSent(page: Page): string[] {
  const sent: string[] = [];
  page.on("websocket", (ws) => ws.on("framesent", (f) => sent.push(String(f.payload))));
  page.on("request", (req) => {
    if (req.method() === "POST" && req.url().includes("/socket.io/")) sent.push(req.postData() ?? "");
  });
  return sent;
}
const LOBBY_REQUEST = /join_lobby|create_lobby|reconnect_with_token/;

test("opening a link joins and creates nothing until a button is pressed", async ({ page }) => {
  test.setTimeout(90_000); // a busy CI runner needs most of the usual 30s
  const sent = collectSent(page);
  for (const link of ["/game/ABC123", "/room/daily-standup", "/join/ABC123"]) {
    const before = sent.length;
    await page.goto(link);
    await expect(page.getByPlaceholder(/enter your name/i).first()).toBeVisible();
    // The socket has opened once its first message (Socket.IO's "40") is out.
    await expect.poll(() => sent.slice(before).some((m) => m.startsWith("40"))).toBe(true);
    await page.waitForTimeout(500);
  }
  expect(sent.filter((m) => LOBBY_REQUEST.test(m))).toEqual([]);

  await page.getByPlaceholder(/enter your name/i).fill("Guest");
  await page.getByRole("button", { name: /^join battle$/i }).last().click();
  await expect.poll(() => sent.some((m) => m.includes("join_lobby"))).toBe(true);
});

test("a guest needs only a name, and sees the lobby's name in the tab once in", async ({ page, browser }) => {
  test.setTimeout(90_000); // a busy CI runner needs most of the usual 30s
  await openPlayScreen(page);
  await openCreateLobbyForm(page);
  await submitCreateLobby(page, { lobbyName: "Team Rocket", playerName: "Host" });
  const code = new URL(page.url()).pathname.split("/")[2];

  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(new URL(`/join/${code}`, page.url()).href);
  await expect(guest).not.toHaveTitle(new RegExp(code));
  await guest.getByPlaceholder(/enter your name/i).fill("Guest");
  await guest.getByRole("button", { name: /^join battle$/i }).last().click();

  await expect(guest.getByRole("button", { name: /confirm avatar/i })).toBeVisible();
  await expect(guest).toHaveTitle("Team Rocket - Scrum Monsters Battle");
  await guestContext.close();
});

test("an invite copied inside a recurring room leads into that room", async ({ page, browser }, testInfo) => {
  test.setTimeout(90_000); // two players and four page loads: a busy CI runner needs more than 30s
  const room = `standup-${testInfo.project.name}-${Date.now().toString(36)}`;
  await seedTutorialSeen(page);
  // Reading the clipboard needs a permission that Firefox doesn't have.
  await page.addInitScript(() => {
    const w = window as unknown as { copied: string[] };
    w.copied = [];
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text: string) => void w.copied.push(text) },
    });
  });
  await page.goto(`/room/${room}`);
  await page.getByLabel(/your name/i).fill("Ann");
  await page.getByLabel(/meeting name/i).fill("Standup");
  await page.getByRole("button", { name: /create recurring room/i }).click();
  await confirmAvatar(page);
  await page.getByTitle("Copy lobby code").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { copied: string[] }).copied)).toHaveLength(1);
  const [invite] = await page.evaluate(() => (window as unknown as { copied: string[] }).copied);
  expect(new URL(invite).pathname).toBe(`/room/${room}`);

  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(invite);
  await guest.getByLabel(/your name/i).fill("Bob");

  // "Create" is what the page opens on. It must not replace the open room.
  await guest.getByLabel(/meeting name/i).fill("Mine now");
  await guest.getByRole("button", { name: /create recurring room/i }).click();
  await expect(guest.getByText(/already open/i)).toBeVisible();

  await guest.getByRole("button", { name: /^join existing$/i }).click();
  await guest.getByRole("button", { name: /join recurring room/i }).click();
  await expect(guest.getByRole("button", { name: /confirm avatar/i })).toBeVisible();
  await expect(guest).toHaveTitle("Standup - Scrum Monsters Battle");
  await guestContext.close();

  // Everybody has only just left, perhaps through a dropped connection: the room is kept.
  await page.goto("/api/health");
  await page.goto(`/room/${room}`);
  await page.getByLabel(/meeting name/i).fill("Tomorrow");
  await page.getByRole("button", { name: /create recurring room/i }).click();
  await expect(page.getByText(/already open/i)).toBeVisible();
});
