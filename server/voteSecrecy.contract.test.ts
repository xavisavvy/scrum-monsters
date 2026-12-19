// @vitest-environment node
/**
 * Pre-reveal vote secrecy contract (Phase 57, D-32 / SIMPLE-04).
 *
 * Real sockets, real server. While a round is in 'battle'/'scoring', NO payload
 * any client receives (the voter included) may contain a `currentScore` key,
 * across join, late join, duplicate join, token reconnect, team change and
 * full-state sync. Runs in both game modes. After the reveal, values must flow.
 */
import { createServer, type Server as HTTPServer } from 'http';
import type { AddressInfo } from 'net';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { io as ioc, type Socket as ClientSocket } from 'socket.io-client';
import type { ClientToServerEvents, Lobby, LobbySync, Player, ServerToClientEvents } from '../shared/gameEvents';
import { setupWebSocket } from './websocket';
import { sessionManager } from './domains';

type Client = ClientSocket<ServerToClientEvents, ClientToServerEvents>;
type Captured = { client: string; event: string; json: string };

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

const settle = (ms = 200) => new Promise((r) => setTimeout(r, ms));

/** Record every event a client receives from now on. */
function capture(c: Client, label: string, sink: Captured[]): void {
  c.onAny((event: string, ...args: unknown[]) => {
    sink.push({ client: label, event, json: JSON.stringify(args) });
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

async function waitForDisconnect(playerId: string): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if (sessionManager.isPlayerDisconnected(playerId)) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('server never registered the disconnect');
}

const SECRET = /"currentScore"\s*:/;

function expectNoLeak(sink: Captured[], lobbyId: string, label: string): void {
  expect(sessionManager.getLobby(lobbyId)!.gamePhase).toBe('battle');
  const offenders = sink.filter((c) => SECRET.test(c.json));
  expect(
    offenders.map((o) => `${o.client}:${o.event}`),
    `${label}: events carrying currentScore pre-reveal`,
  ).toEqual([]);
}

describe.each(['battle', 'simple'] as const)('pre-reveal vote secrecy (%s mode)', (mode) => {
  async function setupRound() {
    const sink: Captured[] = [];
    const hostClient = await connect();
    const created = next(hostClient, 'lobby_created');
    hostClient.emit('create_lobby', { lobbyName: 'Secrecy', hostName: 'Hosty', initialSettings: { gameMode: mode } });
    const lobbyId = (await created).lobby.id;
    // Host joined as creator; make sure the host is on developers.
    hostClient.emit('change_own_team', { team: 'developers' });

    const aClient = await connect();
    const a = await join(aClient, lobbyId, 'Ann');
    aClient.emit('change_own_team', { team: 'developers' });
    const bClient = await connect();
    await join(bClient, lobbyId, 'Bob');
    bClient.emit('change_own_team', { team: 'qa' });

    hostClient.emit('add_tickets', { tickets: [{ id: 'T-1', title: 'One', description: 'd' }] });
    await settle();
    const battle = next(hostClient, 'battle_started');
    hostClient.emit('start_battle');
    await battle;

    aClient.emit('submit_score', { score: 8 });
    bClient.emit('submit_score', { score: 13 });
    await settle(300);
    expect(sessionManager.getLobby(lobbyId)!.gamePhase).toBe('battle');

    capture(hostClient, 'host', sink);
    capture(aClient, 'ann', sink);
    capture(bClient, 'bob', sink);
    return { sink, lobbyId, hostClient, aClient, bClient, a };
  }

  it('leaks no currentScore on late join, duplicate join, token reconnect, team change or full-state sync', async () => {
    const { sink, lobbyId, hostClient, aClient, a } = await setupRound();

    // Late join
    const cClient = await connect();
    capture(cClient, 'cy', sink);
    const cy = await join(cClient, lobbyId, 'Cy');
    await settle();
    expectNoLeak(sink, lobbyId, 'late join');

    // Duplicate join from the owning socket
    const dup = next(aClient, 'lobby_joined');
    const dupSync = next(aClient, 'lobby_sync');
    aClient.emit('join_lobby', { lobbyId, playerName: 'Ann' });
    await dup;
    const annToken = (await dupSync).reconnectToken; // a re-join rotates the token
    await settle();
    expectNoLeak(sink, lobbyId, 'duplicate join');

    // Team change
    cClient.emit('change_own_team', { team: 'qa' });
    await settle();
    expectNoLeak(sink, lobbyId, 'team change');
    expect(cy.player.name).toBe('Cy');

    // Token reconnect
    aClient.disconnect();
    await waitForDisconnect(a.player.id);
    const back = await connect();
    capture(back, 'ann-back', sink);
    const response = next(back, 'reconnect_response');
    back.emit('reconnect_with_token', { reconnectToken: annToken });
    expect((await response).result).toBe('success');
    await settle();
    expectNoLeak(sink, lobbyId, 'token reconnect');

    // Sanity: the scan sees events at all (full-state and sync reached the clients)
    const seen = new Set(sink.map((c) => c.event));
    expect(seen.has('player_joined')).toBe(true);
    expect(seen.has('reconnect_response')).toBe(true);
    expect(hostClient.connected).toBe(true);
  });

  it('still delivers the vote values in estimation:votes_revealed after force_reveal', async () => {
    const { sink, hostClient } = await setupRound();
    hostClient.emit('force_reveal');
    await settle(400);
    const revealed = sink.filter((c) => c.event === 'estimation:votes_revealed');
    expect(revealed.length).toBeGreaterThan(0);
    expect(revealed.some((r) => /\b8\b/.test(r.json))).toBe(true);
  });
  it.runIf(mode === 'simple')('accepts a break vote, hides it before the reveal and shows it after', async () => {
    const { sink, lobbyId, hostClient, aClient, bClient } = await setupRound();
    hostClient.emit('submit_score', { score: 'break' });
    bClient.emit('submit_score', { score: 'break' });
    await settle(300);
    const lobby = sessionManager.getLobby(lobbyId)!;
    expect(lobby.gamePhase).toBe('battle');
    expect(lobby.players.filter((p) => p.hasSubmittedScore)).toHaveLength(3);
    expectNoLeak(sink, lobbyId, 'break vote');
    // The break value itself is never on the wire before the reveal (payload JSON only).
    expect(sink.filter((c) => /break/.test(c.json)).map((c) => `${c.client}:${c.event}`)).toEqual([]);
    // The first break vote is announced like any other vote (hasVoted only).
    expect(sink.some((c) => c.client === 'ann' && c.event === 'estimation:vote_cast')).toBe(true);

    hostClient.emit('force_reveal');
    await settle(400);
    const revealed = sink.filter((c) => c.event === 'estimation:votes_revealed');
    expect(revealed.some((r) => /break/.test(r.json))).toBe(true);
    expect(aClient.connected).toBe(true);
  });

  it.runIf(mode === 'battle')('rejects a break vote in Battle with no vote_cast', async () => {
    const { sink, lobbyId, hostClient } = await setupRound();
    hostClient.emit('submit_score', { score: 'break' });
    await settle(300);
    const host = sessionManager.getLobby(lobbyId)!.players.find((p) => p.name === 'Hosty')!;
    expect(host.hasSubmittedScore).toBeFalsy();
    expect(sink.filter((c) => c.event === 'estimation:vote_cast')).toEqual([]);
  });

  it.runIf(mode === 'simple')('clears the vote and tells others when a voter switches team mid-round', async () => {
    const { sink, lobbyId, aClient, hostClient } = await setupRound();
    aClient.emit('change_own_team', { team: 'qa' });
    await settle(300);
    const ann = sessionManager.getLobby(lobbyId)!.players.find((p) => p.name === 'Ann')!;
    expect(ann.team).toBe('qa');
    expect(ann.hasSubmittedScore).toBeFalsy();
    expect(ann.currentScore).toBeUndefined();
    const changed = sink.filter((c) => c.client === 'host' && c.event === 'session:team_changed');
    expect(changed.some((c) => /seatIndex/.test(c.json))).toBe(true);
    expect(hostClient.connected).toBe(true);
  });
});
