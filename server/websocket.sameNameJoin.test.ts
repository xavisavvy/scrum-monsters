// @vitest-environment node
/**
 * Same-name join_lobby through real sockets (55.1-17, D-19; Review WR-02 / WR-03).
 *
 * An in-process Socket.IO server (setupWebSocket) with socket.io-client
 * clients, so the wiring in server/websocket.ts (socket.data.playerId as the
 * requesting identity, token reconnects, disconnect grace) is exercised end to
 * end rather than only through SessionManager.
 */
import { createServer, type Server as HTTPServer } from 'http';
import type { AddressInfo } from 'net';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { io as ioc, type Socket as ClientSocket } from 'socket.io-client';
import type { ClientToServerEvents, LobbySync, Lobby, Player, ServerToClientEvents } from '../shared/gameEvents';
import { setupWebSocket } from './websocket';
import { sessionManager } from './domains';

type Client = ClientSocket<ServerToClientEvents, ClientToServerEvents>;

let httpServer: HTTPServer;
let cleanup: () => void;
let closeIo: () => Promise<void>;
let url = '';
const clients: Client[] = [];

beforeAll(async () => {
  httpServer = createServer();
  const ws = setupWebSocket(httpServer);
  cleanup = ws.cleanup;
  closeIo = () => new Promise((resolve) => ws.io.close(() => resolve()));
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
});

afterEach(() => {
  for (const c of clients.splice(0)) c.disconnect();
});

afterAll(async () => {
  cleanup();
  await closeIo();
});

async function connect(): Promise<Client> {
  const c: Client = ioc(url, { transports: ['websocket'], forceNew: true, reconnection: false });
  clients.push(c);
  await new Promise<void>((resolve, reject) => {
    c.once('connect', () => resolve());
    c.once('connect_error', reject);
  });
  return c;
}

function next<E extends keyof ServerToClientEvents>(
  c: Client,
  event: E,
): Promise<Parameters<ServerToClientEvents[E]>[0]> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out waiting for ${String(event)}`)), 3000);
    (c as unknown as { once: (e: string, fn: (d: unknown) => void) => void }).once(event as string, (d) => {
      clearTimeout(timer);
      resolve(d as Parameters<ServerToClientEvents[E]>[0]);
    });
  });
}

async function createLobby(name: string): Promise<{ client: Client; lobby: Lobby; sync: LobbySync }> {
  const client = await connect();
  const created = next(client, 'lobby_created');
  const sync = next(client, 'lobby_sync');
  client.emit('create_lobby', { lobbyName: 'L', hostName: name });
  return { client, lobby: (await created).lobby, sync: await sync };
}

async function join(
  client: Client,
  lobbyId: string,
  playerName: string,
): Promise<{ player: Player; lobby: Lobby; sync: LobbySync }> {
  const joined = next(client, 'lobby_joined');
  const sync = next(client, 'lobby_sync');
  client.emit('join_lobby', { lobbyId, playerName });
  const { player, lobby } = await joined;
  return { player, lobby, sync: await sync };
}

/** Wait until the server has run its disconnect handler for this player. */
async function waitForDisconnect(playerId: string): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if (sessionManager.isPlayerDisconnected(playerId)) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('server never registered the disconnect');
}

const serverLobby = (id: string) => sessionManager.getLobby(id)!;

describe('join_lobby with a name already in the lobby (socket level)', () => {
  it('two sockets with the same name get distinct players', async () => {
    const host = await createLobby('Alice');
    const other = await connect();
    const res = await join(other, host.lobby.id, 'Alice');
    expect(res.player.name).toBe('Alice (2)');
    expect(res.player.id).not.toBe(host.lobby.hostId);
    expect(serverLobby(host.lobby.id).players.map((p) => p.name).sort()).toEqual(['Alice', 'Alice (2)']);
  });

  it('a duplicate join_lobby from the same socket after a suffix returns its own record (WR-02)', async () => {
    const host = await createLobby('Alice');
    const other = await connect();
    const first = await join(other, host.lobby.id, 'Alice');
    expect(first.player.name).toBe('Alice (2)');

    const retry = await join(other, host.lobby.id, 'Alice');
    expect(retry.player.id).toBe(first.player.id);
    expect(retry.player.name).toBe('Alice (2)');
    expect(serverLobby(host.lobby.id).players).toHaveLength(2);
  });

  it('the host socket retrying join_lobby gets the host record back', async () => {
    const host = await createLobby('Alice');
    const retry = await join(host.client, host.lobby.id, 'Alice');
    expect(retry.player.id).toBe(host.lobby.hostId);
    expect(serverLobby(host.lobby.id).players).toHaveLength(1);
  });

  it('a same-name join while the host is in its grace window is suffixed; the host reclaims by token', async () => {
    const host = await createLobby('Alice');
    const bob = await connect();
    await join(bob, host.lobby.id, 'Bob');

    const hostId = host.lobby.hostId;
    host.client.disconnect();
    await waitForDisconnect(hostId);

    const imp = await connect();
    const res = await join(imp, host.lobby.id, 'Alice');
    expect(res.player.name).toBe('Alice (2)');
    expect(res.player.isHost).toBe(false);
    expect(serverLobby(host.lobby.id).hostId).toBe(hostId);

    const back = await connect();
    const reconnected = next(back, 'reconnect_response');
    back.emit('reconnect_with_token', { reconnectToken: host.sync.reconnectToken });
    expect((await reconnected).result).toBe('success');
    expect(serverLobby(host.lobby.id).hostId).toBe(hostId);
  });

  it('a same-name join cannot take over an ordinary player in their grace window (WR-03)', async () => {
    const host = await createLobby('Host');
    const bobClient = await connect();
    const bob = await join(bobClient, host.lobby.id, 'Bob');
    bobClient.disconnect();
    await waitForDisconnect(bob.player.id);

    const imp = await connect();
    const res = await join(imp, host.lobby.id, 'Bob');
    expect(res.player.name).toBe('Bob (2)');
    expect(res.player.id).not.toBe(bob.player.id);
    expect(serverLobby(host.lobby.id).players.some((p) => p.id === bob.player.id)).toBe(true);

    // The real Bob's tab comes back: his token still reclaims "Bob".
    const back = await connect();
    const reconnected = next(back, 'reconnect_response');
    back.emit('reconnect_with_token', { reconnectToken: bob.sync.reconnectToken });
    expect((await reconnected).result).toBe('success');
    expect(serverLobby(host.lobby.id).players.find((p) => p.id === bob.player.id)?.name).toBe('Bob');
  });
});
