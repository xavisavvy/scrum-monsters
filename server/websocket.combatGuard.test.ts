// @vitest-environment node
/**
 * SIMPLE-02 combat-only event guard through real sockets (Phase 56-04).
 */
import { createServer, type Server as HTTPServer } from 'http';
import type { AddressInfo } from 'net';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { io as ioc, type Socket as ClientSocket } from 'socket.io-client';
import type { ClientToServerEvents, Lobby, Player, ServerToClientEvents } from '../shared/gameEvents';
import { setupWebSocket } from './websocket';
import { gameState } from './gameState';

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
  vi.restoreAllMocks();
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

async function createLobby(name: string, initialSettings?: unknown): Promise<{ client: Client; lobby: Lobby }> {
  const client = await connect();
  const created = next(client, 'lobby_created');
  client.emit('create_lobby', { lobbyName: 'L', hostName: name, ...(initialSettings ? { initialSettings } : {}) } as never);
  return { client, lobby: (await created).lobby };
}

async function join(client: Client, lobbyId: string, playerName: string): Promise<Player> {
  const joined = next(client, 'lobby_joined');
  client.emit('join_lobby', { lobbyId, playerName });
  return (await joined).player;
}

/** Round-trip through toggle_ready so earlier events have certainly been processed. */
async function flush(client: Client): Promise<void> {
  const ev = next(client, 'session:player_ready_changed' as never);
  client.emit('toggle_ready', { ready: true });
  await ev;
  await new Promise((r) => setTimeout(r, 100));
}

describe('changing character', () => {
  it('works in the lobby, not in a battle, and a late joiner still picks', async () => {
    const { client, lobby } = await createLobby('Host');
    const avatar = () => gameState.getLobby(lobby.id)!.players[0].avatar;
    client.emit('select_avatar', { avatarClass: 'wizard' });
    client.emit('select_avatar', { avatarClass: 'bard' });
    await flush(client);
    expect(avatar()).toBe('bard');

    gameState.getLobby(lobby.id)!.gamePhase = 'battle';
    const refused = next(client, 'game_error');
    client.emit('select_avatar', { avatarClass: 'monk' });
    expect((await refused).message).toMatch(/only change character in the lobby/);
    expect(avatar()).toBe('bard');

    const late = await connect();
    const player = await join(late, lobby.id, 'Late');
    const picked = next(client, 'session:avatar_selected');
    late.emit('select_avatar', { avatarClass: 'monk' });
    expect(await picked).toMatchObject({ playerId: player.id, avatar: 'monk' });
  });
});

describe('combat-only event guard', () => {
  it('drops attack_boss in a Simple lobby', async () => {
    const spy = vi.spyOn(gameState, 'attackBoss');
    const host = await createLobby('Host', { gameMode: 'simple' });
    expect(host.lobby.gameMode).toBe('simple');
    const errors: unknown[] = [];
    host.client.on('game_error', (e) => errors.push(e));
    host.client.emit('attack_boss', { damage: 10 });
    await flush(host.client);
    expect(spy).not.toHaveBeenCalled();
    expect(errors).toEqual([]);
  });

  it('lets attack_boss through in a Battle lobby', async () => {
    const spy = vi.spyOn(gameState, 'attackBoss');
    const host = await createLobby('Host');
    host.client.emit('attack_boss', { damage: 10 });
    await flush(host.client);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('does not block toggle_ready in a Simple lobby', async () => {
    const host = await createLobby('Host', { gameMode: 'simple' });
    const ev = next(host.client, 'session:player_ready_changed' as never);
    host.client.emit('toggle_ready', { ready: true });
    await expect(ev).resolves.toBeDefined();
  });

  it('broadcasts the mode switch to everyone and rejects non-hosts', async () => {
    const host = await createLobby('Host', { gameMode: 'simple' });
    const other = await connect();
    await join(other, host.lobby.id, 'Bob');

    const hostSeen = next(host.client, 'session:settings_updated' as never) as Promise<{ gameMode?: string }>;
    const otherSeen = next(other, 'session:settings_updated' as never) as Promise<{ gameMode?: string }>;
    host.client.emit('update_game_mode', { gameMode: 'battle' });
    expect((await hostSeen).gameMode).toBe('battle');
    expect((await otherSeen).gameMode).toBe('battle');

    const err = next(other, 'game_error' as never) as Promise<{ code?: string }>;
    other.emit('update_game_mode', { gameMode: 'simple' });
    expect((await err).code).toBe('game_mode_forbidden');
  });
});
