import { afterEach, beforeEach, describe, expect, it } from "vitest";
import http from "http";
import net, { type AddressInfo } from "net";
import { handleBrokenRequests } from "./brokenRequestHandler";

const BAD_COOKIE = "Cookie: a=\x01\r\n";
const BODY = JSON.stringify({ a: "x".repeat(200) });

describe("handleBrokenRequests", () => {
  let server: http.Server;
  let port: number;

  beforeEach(async () => {
    server = http.createServer((req, res) => {
      if (req.url === "/partial") res.write("part");
      else res.end("fine");
    });
    handleBrokenRequests(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterEach(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  /** Sends each part once the reply to the previous one has had time to arrive. */
  function send(parts: string[]): Promise<{ reply: string; error?: string }> {
    return new Promise((resolve) => {
      const socket = net.connect({ port, host: "127.0.0.1", allowHalfOpen: true });
      let reply = "";
      let error: string | undefined;
      socket.on("data", (chunk) => (reply += chunk));
      socket.on("error", (err: NodeJS.ErrnoException) => (error = err.code));
      socket.on("close", () => resolve({ reply, error }));
      socket.on("connect", async () => {
        for (const part of parts) {
          socket.write(part);
          await new Promise((r) => setTimeout(r, 30));
        }
        socket.end();
      });
    });
  }

  it("sends a complete reply when the body arrives after the broken headers", async () => {
    const head = `PUT / HTTP/1.1\r\nHost: x\r\n${BAD_COOKIE}Content-Length: ${BODY.length}\r\n\r\n`;
    const { reply, error } = await send([head, BODY.slice(0, 100), BODY.slice(100)]);

    expect(error).toBeUndefined();
    expect(reply).toBe("HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
  });

  it("answers oversized headers with 431", async () => {
    const { reply } = await send([`GET / HTTP/1.1\r\nHost: x\r\nX-Big: ${"x".repeat(20000)}\r\n\r\n`]);

    expect(reply).toMatch(/^HTTP\/1\.1 431 /);
  });

  it("cuts off a client that never hangs up", async () => {
    const closed = new Promise<void>((resolve) => {
      server.once("connection", (socket) => socket.once("close", () => resolve()));
    });
    const client = net.connect({ port, host: "127.0.0.1", allowHalfOpen: true });
    client.on("error", () => {});
    client.write(`GET / HTTP/1.1\r\nHost: x\r\n${BAD_COOKIE}\r\n`);

    await closed;
    client.destroy();
  });

  it("does not write a second reply into one already under way", async () => {
    const { reply } = await send(["GET /partial HTTP/1.1\r\nHost: x\r\n\r\n", "not http\r\n\r\n"]);

    expect(reply).toMatch(/^HTTP\/1\.1 200 /);
    expect(reply).not.toContain("400 Bad Request");
  });

  it("leaves valid requests alone", async () => {
    const { reply } = await send(["GET / HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n"]);

    expect(reply).toMatch(/^HTTP\/1\.1 200 /);
    expect(reply).toContain("fine");
  });
});
