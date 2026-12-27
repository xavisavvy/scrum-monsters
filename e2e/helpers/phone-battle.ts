import path from "node:path";
import { expect, type Page } from "@playwright/test";
import { io, type Socket } from "socket.io-client";
import { checkLayout, type PhoneSize } from "./layout-checks";
import { confirmAvatar } from "./lobby-flow";
import { openLobbyTab, resizePhone } from "./phone";

/** Shared steps of the phone battle specs (66-22). They need the dev server. */

export const BASE = () => process.env.BASE_URL || "http://localhost:5000";

/** A new lobby with the page as host, past the avatar screen. Returns the lobby code. */
export async function createPhoneLobby(page: Page, team: "Developers" | "Spectators" = "Developers"): Promise<string> {
  await page.goto("/play");
  await page.getByRole("button", { name: "Create Battle Lobby" }).click();
  await page.locator('input[name="hostName"]').fill("Host");
  await page.locator('input[name="lobbyName"]').fill("Phone battle");
  await page.getByRole("button", { name: /create battle lobby/i }).click();
  await page.waitForURL(/\/game\/[A-Z0-9]{6}/, { timeout: 30_000 });
  await confirmAvatar(page);
  await openLobbyTab(page, "Party");
  await page.getByRole("button", { name: new RegExp(`^${team}`) }).click();
  return /\/game\/([A-Z0-9]{6})/.exec(page.url())![1];
}

export async function beginBattle(page: Page, tickets: string[]): Promise<void> {
  await openLobbyTab(page, "Tickets");
  for (const ticket of tickets) {
    await page.getByLabel("Add tickets").fill(ticket);
    await page.getByRole("button", { name: /^Add$/ }).click();
  }
  await page.getByRole("button", { name: /begin battle/i }).click();
  await expect(page.getByTestId("sprite-box")).toBeVisible({ timeout: 20_000 });
}

/** Sends a socket event as the page's own player. */
export async function emitFrom(page: Page, event: string, data?: unknown): Promise<void> {
  await page.evaluate(
    async ([name, payload]) => {
      const path = "/src/lib/stores/useWebSocket.tsx";
      const { useWebSocket } = await import(/* @vite-ignore */ path);
      useWebSocket.getState().emit(name, payload);
    },
    [event, data] as const,
  );
}

export interface Raider {
  id: string;
  socket: Socket;
}

/** A developer that joins through a socket of its own and can be driven by hand. */
export function joinRaider(lobbyId: string, name: string): Promise<Raider> {
  return new Promise((resolve, reject) => {
    const socket: Socket = io(BASE(), { transports: ["websocket"], forceNew: true, reconnection: false });
    const timer = setTimeout(() => reject(new Error(`${name} could not join`)), 30_000);
    socket.on("connect", () => socket.emit("join_lobby", { lobbyId, playerName: name }));
    socket.on("lobby_joined", (payload: { player: { id: string } }) => {
      clearTimeout(timer);
      socket.emit("select_avatar", { avatarClass: "warrior" });
      resolve({ id: payload.player.id, socket });
    });
  });
}

export async function shoot(page: Page, name: string): Promise<void> {
  const dir = process.env.E2E_SHOT_DIR;
  if (dir) await page.screenshot({ path: path.join(dir, `${name}.png`) });
}

/** resizePhone, then every UI-SPEC rule. The hero line measures itself, so it may follow a frame later. */
export async function checkAt(page: Page, size: PhoneSize, state: string): Promise<void> {
  await resizePhone(page, size);
  await expect(async () => {
    expect(await checkLayout(page, { state: `${state} ${size.name}` })).toEqual([]);
  }).toPass({ timeout: 3_000 });
}
