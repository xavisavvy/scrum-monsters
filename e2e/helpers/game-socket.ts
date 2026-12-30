import { writeFile } from "node:fs/promises";
import type { Page, TestInfo } from "@playwright/test";

/** For page.routeWebSocket: the game's own Socket.IO connection and nothing else. */
export const isGameSocket = (url: URL): boolean => url.pathname.startsWith("/socket.io/");

/**
 * Notes every game-socket message twice: when the browser's real socket has it, and
 * when the app is given it. In between sits page.routeWebSocket, so the two lists show
 * whether that proxy lost, delayed or reordered one. Call it after routeWebSocket and
 * before the page opens. Only event names, seqs and times are kept: the messages
 * themselves carry reconnect tokens.
 *
 * Returns a function that attaches both lists to the test. Call it while the page is open.
 */
export async function recordGameSocket(page: Page): Promise<(testInfo: TestInfo) => Promise<void>> {
  const browser: string[] = [];
  const label = (message: string): string => {
    const event = /^42\["([^"]+)"/.exec(message)?.[1];
    if (!event) return `packet ${message.slice(0, 2)}`;
    // emitToLobby puts seq and timestamp last, so a seq inside a payload is not taken for it.
    const seq = /"seq":(\d+),"timestamp":\d+\}\]$/.exec(message)?.[1];
    return seq ? `${event} seq=${seq}` : event;
  };
  const at = (time: number) => new Date(time).toISOString().slice(11, 23);

  page.on("websocket", (ws) => {
    if (!isGameSocket(new URL(ws.url()))) return;
    const note = (what: string) => browser.push(`${at(Date.now())} ${what}`);
    note("opened");
    ws.on("framesent", (frame) => note(`sent ${label(String(frame.payload))}`));
    ws.on("framereceived", (frame) => note(`received ${label(String(frame.payload))}`));
    ws.on("close", () => note("closed"));
  });

  await page.addInitScript(() => {
    const seen: Array<[number, string]> = [];
    (window as unknown as { __gameSocketSeen: typeof seen }).__gameSocketSeen = seen;
    const Socket = window.WebSocket;
    window.WebSocket = class extends Socket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        if (!new URL(url, document.baseURI).pathname.startsWith("/socket.io/")) return;
        this.addEventListener("message", (e) => seen.push([Date.now(), String(e.data)]));
      }
    };
  });

  return async (testInfo) => {
    const seen = await page
      .evaluate(() => (window as unknown as { __gameSocketSeen: Array<[number, string]> }).__gameSocketSeen)
      .catch(() => null);
    const app = seen ? seen.map(([time, message]) => `${at(time)} ${label(message)}`) : ["(the page was gone)"];
    // A file, so it stays next to the screenshots whichever reporter runs.
    const path = testInfo.outputPath("game-socket.txt");
    await writeFile(path, ["Browser socket:", ...browser, "", "Given to the app:", ...app].join("\n"));
    await testInfo.attach("game-socket.txt", { contentType: "text/plain", path });
  };
}
