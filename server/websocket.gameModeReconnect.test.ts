// @vitest-environment node
/**
 * Game mode over real sockets (Phase 56-08, SC1 / SC4 / T-56-26 / T-56-28).
 *
 * The mode must survive create, join, live switch, token reconnect and late
 * join, and must be locked once a round has started.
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

/** Collect every `event` a client receives from now on. */
function collect<E extends keyof ServerToClientEvents>(c: Client, event: E): Array<Parameters<ServerToClientEvents[E]>[0]> {
  const got: Array<Parameters<ServerToClientEvents[E]>[0]> = [];
  (c as unknown as { on: (e: string, fn: (d: unknown) => void) => void }).on(event as string, (d) => {
    got.push(d as Parameters<ServerToClientEvents[E]>[0]);
  });
  return got;
}

const settle = (ms = 150) => new Promise((r) => setTimeout(r, ms));

async function createSimpleLobby(hostName: string) {
  const client = await connect();
  const created = next(client, 'lobby_created');
  const sync = next(client, 'lobby_sync');
  client.emit('create_lobby', { lobbyName: 'Mode', hostName, initialSettings: { gameMode: 'simple' } });
  return { client, lobby: (await created).lobby, sync: await sync };
}

async function startRound(host: Client, bob: Client) {
  bob.emit('change_own_team', { team: 'developers' });
  host.emit('add_tickets', { tickets: [{ id: 'T-1', title: 'One', description: 'd' }, { id: 'T-2', title: 'Two', description: 'd' }] });
  await settle();
  const battle = next(host, 'battle_started');
  host.emit('start_battle');
  await battle;
}

describe('a new host and the message numbers', () => {
  it('lobby_created tells the host where the numbers stand, so the first pick is the next one', async () => {
    const client = await connect();
    const created = next(client, 'lobby_created');
    const picked = next(client, 'session:avatar_selected');
    client.emit('create_lobby', { lobbyName: 'Seq', hostName: 'Hosty' });
    const { seq } = await created;
    client.emit('select_avatar', { avatarClass: 'wizard' });
    expect(seq).toBeGreaterThan(0);
    expect((await picked).seq).toBe(seq! + 1);
  });
});

describe('game mode over real sockets', () => {
  it('create_lobby with gameMode simple and a joining player both see simple', async () => {
    const host = await createSimpleLobby('Hosty');
    expect(host.lobby.gameMode).toBe('simple');
    expect(host.sync.lobby.gameMode).toBe('simple');
    const bobClient = await connect();
    const bob = await join(bobClient, host.lobby.id, 'Bob');
    expect(bob.lobby.gameMode).toBe('simple');
  });

  it('a host switch reaches every client as settings_updated and clears Ready, both ways', async () => {
    const host = await createSimpleLobby('Hosty');
    const bobClient = await connect();
    const bob = await join(bobClient, host.lobby.id, 'Bob');

    bobClient.emit('toggle_ready', { ready: true });
    await settle();
    expect(serverLobby(host.lobby.id).players.find((p) => p.id === bob.player.id)?.isReady).toBe(true);

    const settings = collect(bobClient, 'session:settings_updated');
    const hostSettings = collect(host.client, 'session:settings_updated');
    const ready = collect(bobClient, 'session:player_ready_changed');
    host.client.emit('update_game_mode', { gameMode: 'battle' });
    await settle();

    expect(settings).toHaveLength(1);
    expect(settings[0]).toMatchObject({ gameMode: 'battle', changedByName: 'Hosty' });
    expect(hostSettings[0]).toMatchObject({ gameMode: 'battle', changedByName: 'Hosty' });
    expect(ready.some((r) => r.playerId === bob.player.id && r.isReady === false)).toBe(true);
    expect(serverLobby(host.lobby.id).gameMode).toBe('battle');

    host.client.emit('update_game_mode', { gameMode: 'simple' });
    await settle();
    expect(settings).toHaveLength(2);
    expect(settings[1]).toMatchObject({ gameMode: 'simple', changedByName: 'Hosty' });
    expect(serverLobby(host.lobby.id).gameMode).toBe('simple');
  });

  it('a mid-round token reconnect hydrates gameMode simple on every path; a late joiner gets it too', async () => {
    const host = await createSimpleLobby('Hosty');
    const bobClient = await connect();
    const bob = await join(bobClient, host.lobby.id, 'Bob');
    await startRound(host.client, bobClient);
    expect(serverLobby(host.lobby.id).gamePhase).toBe('battle');

    bobClient.disconnect();
    await waitForDisconnect(bob.player.id);

    const back = await connect();
    const lobbySync = next(back, 'lobby_sync');
    const response = next(back, 'reconnect_response');
    const full = next(back, 'system:full_state');
    back.emit('reconnect_with_token', { reconnectToken: bob.sync.reconnectToken });

    expect((await response).result).toBe('success');
    expect((await lobbySync).lobby.gameMode).toBe('simple');
    expect((await response).lobbySync?.lobby.gameMode).toBe('simple');
    expect(((await full) as { lobby: Lobby }).lobby.gameMode).toBe('simple');

    const lateClient = await connect();
    const late = await join(lateClient, host.lobby.id, 'Cy');
    expect(late.lobby.gameMode).toBe('simple');
    expect(late.sync.lobby.gameMode).toBe('simple');
  });

  it('update_game_mode during a round is refused with game_mode_locked and nothing is broadcast', async () => {
    const host = await createSimpleLobby('Hosty');
    const bobClient = await connect();
    await join(bobClient, host.lobby.id, 'Bob');
    await startRound(host.client, bobClient);

    const settings = collect(bobClient, 'session:settings_updated');
    const hostSettings = collect(host.client, 'session:settings_updated');
    const err = next(host.client, 'game_error');
    host.client.emit('update_game_mode', { gameMode: 'battle' });
    expect(await err).toMatchObject({ code: 'game_mode_locked' });
    await settle();
    expect(settings).toHaveLength(0);
    expect(hostSettings).toHaveLength(0);
    expect(serverLobby(host.lobby.id).gameMode).toBe('simple');
  });
});
