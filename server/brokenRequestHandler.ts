import type { Server } from "http";
import type { Duplex } from "stream";

const STATUS_LINES: Record<string, string> = {
  HPE_HEADER_OVERFLOW: "431 Request Header Fields Too Large",
  HPE_CHUNK_EXTENSIONS_OVERFLOW: "413 Payload Too Large",
  ERR_HTTP_REQUEST_TIMEOUT: "408 Request Timeout",
};

/** How long a client gets to finish sending before the connection is cut. */
const CLOSE_AFTER_MS = 1000;

/**
 * Answers requests that Node cannot parse, which never reach Express.
 *
 * Node's own reply has no length and destroys the socket straight away. If the
 * request body is still arriving, that resets the connection and the client can
 * lose the reply. This sends a complete reply, then lets the client finish.
 */
export function handleBrokenRequests(server: Server): void {
  const answered = new WeakSet<Duplex>();

  server.on("clientError", (err: NodeJS.ErrnoException, socket) => {
    // The rest of a broken request raises this again for the same socket.
    if (answered.has(socket)) return;
    answered.add(socket);

    // Same private field Node checks: a reply already under way can't take another.
    const current = (socket as Duplex & { _httpMessage?: { headersSent: boolean } })._httpMessage;
    if (err.code === "ECONNRESET" || !socket.writable || current?.headersSent) {
      socket.destroy();
      return;
    }

    const status = STATUS_LINES[err.code ?? ""] ?? "400 Bad Request";
    socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);

    const timer = setTimeout(() => socket.destroy(), CLOSE_AFTER_MS);
    timer.unref();
    socket.once("close", () => clearTimeout(timer));
  });
}
