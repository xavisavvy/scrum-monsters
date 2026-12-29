// @vitest-environment node
/**
 * remove_player through real sockets (Phase 64: SC2, SC3, SC4, D-05, D-08).
 *
 * An in-process Socket.IO server (setupWebSocket) with socket.io-client clients,
 * as in websocket.sameNameJoin.test.ts. The vote cases drive the same sockets:
 * the estimation harness would claim the event emitter with a fake io.
 */
import { createServer, type Server as HTTPServer } from 'http';
import type { AddressInfo } from 'net';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { io as ioc, type Socket as ClientSocket } from 'socket.io-client';
import type { ClientToServerEvents, LobbySync, Lobby, Player, ServerToClientEvents } from '../shared/gameEvents';
import { setupWebSocket } from './websocket';
import { combatManager, estimationManager, sessionManager } from './domains';

type Client = ClientSocket<ServerToClientEvents, ClientToServerEvents>;
type Payload<E extends keyof ServerToClientEvents> = Parameters<ServerToClientEvents[E]>[0];
type Listen = (event: string, fn: (d: unknown) => void) => void;

interface Member {
  client: Client;
  id: string;
  name: string;
  token: string;
}

let httpServer: HTTPServer;
let cleanup: () => void;
let closeIo: () => Promise<void>;
let url = '';
const clients: Client[] = [];
const lobbyIds: string[] = [];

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
  for (const id of lobbyIds.splice(0)) {
    combatManager.cleanupLobby(id);
    estimationManager.cleanupLobby(id);
  }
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

/** The next `event` on this client that matches. */
function next<E extends keyof ServerToClientEvents>(
  c: Client,
  event: E,
  match: (d: Payload<E>) => boolean = () => true,
): Promise<Payload<E>> {
  return new Promise((resolve, reject) => {
    const socket = c as unknown as { on: Listen; off: Listen };
    const onEvent = (d: unknown) => {
      if (!match(d as Payload<E>)) return;
      clearTimeout(timer);
      socket.off(event as string, onEvent);
      resolve(d as Payload<E>);
    };
    const timer = setTimeout(() => {
      socket.off(event as string, onEvent);
      reject(new Error(`timed out waiting for ${String(event)}`));
    }, 3000);
    socket.on(event as string, onEvent);
  });
}

/** Every `event` this client receives from now on. */
function record<E extends keyof ServerToClientEvents>(c: Client, event: E): Payload<E>[] {
  const seen: Payload<E>[] = [];
  (c as unknown as { on: Listen }).on(event as string, (d) => seen.push(d as Payload<E>));
  return seen;
}

/** Wait until the server state says so. */
async function until(done: () => boolean, what: string): Promise<void> {
  for (let i = 0; i < 300; i++) {
    if (done()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`server never reached: ${what}`);
}

const serverLobby = (id: string) => sessionManager.getLobby(id)!;
const inLobby = (lobbyId: string, playerId: string) => serverLobby(lobbyId).players.find((p) => p.id === playerId);

async function createLobby(name = 'Host'): Promise<{ host: Member; lobbyId: string }> {
  const client = await connect();
  const created = next(client, 'lobby_created');
  const sync = next(client, 'lobby_sync');
  client.emit('create_lobby', { lobbyName: 'L', hostName: name });
  const lobby: Lobby = (await created).lobby;
  const token = ((await sync) as LobbySync).reconnectToken;
  lobbyIds.push(lobby.id);
  return { host: { client, id: lobby.hostId, name, token }, lobbyId: lobby.id };
}

async function sendJoin(client: Client, lobbyId: string, playerName: string): Promise<{ player: Player; token: string }> {
  const joined = next(client, 'lobby_joined');
  const sync = next(client, 'lobby_sync');
  client.emit('join_lobby', { lobbyId, playerName });
  return { player: (await joined).player, token: (await sync).reconnectToken };
}

async function join(lobbyId: string, name: string): Promise<Member> {
  const client = await connect();
  const { player, token } = await sendJoin(client, lobbyId, name);
  return { client, id: player.id, name, token };
}

/** Close the player's socket and wait for the server to notice. */
async function goOffline(m: Member): Promise<void> {
  m.client.disconnect();
  await until(() => sessionManager.isPlayerDisconnected(m.id), `${m.name} offline`);
}

/** Send remove_player and wait until the lobby has heard of it. */
async function remove(actor: Member, lobbyId: string, target: Member): Promise<Payload<'session:player_left'>> {
  const left = next(actor.client, 'session:player_left', (d) => d.playerId === target.id);
  actor.client.emit('remove_player', { targetPlayerId: target.id });
  const payload = await left;
  expect(inLobby(lobbyId, target.id)).toBeUndefined();
  return payload;
}

/** Send remove_player and return the refusal. */
async function refused(actor: Member, targetPlayerId: string): Promise<Payload<'game_error'>> {
  const error = next(actor.client, 'game_error');
  actor.client.emit('remove_player', { targetPlayerId });
  return error;
}

async function reconnect(token: string) {
  const client = await connect();
  const syncs = record(client, 'lobby_sync');
  const answer = next(client, 'reconnect_response');
  client.emit('reconnect_with_token', { reconnectToken: token });
  return { client, response: await answer, syncs };
}

function expectGoneEverywhere(lobbyId: string, playerId: string): void {
  const lobby = serverLobby(lobbyId);
  expect(lobby.players.map((p) => p.id)).not.toContain(playerId);
  expect(Object.values(lobby.teams).flat().map((p) => p.id)).not.toContain(playerId);
  expect(lobby.coHostIds ?? []).not.toContain(playerId);
  expect(lobby.offlinePlayerIds ?? []).not.toContain(playerId);
  expect(sessionManager.isPlayerDisconnected(playerId)).toBe(false);
}

async function makeCoHost(host: Member, lobbyId: string, target: Member): Promise<void> {
  host.client.emit('add_co_host', { targetPlayerId: target.id });
  await until(() => (serverLobby(lobbyId).coHostIds ?? []).includes(target.id), `${target.name} co-host`);
}

/** The host starts as a spectator: move them to the developers so they can vote. */
async function hostVotes(host: Member, lobbyId: string): Promise<void> {
  host.client.emit('change_own_team', { team: 'developers' });
  await until(() => inLobby(lobbyId, host.id)?.team === 'developers', 'host on developers');
}

async function addTicketAndStart(host: Member, lobbyId: string): Promise<void> {
  host.client.emit('add_tickets', { tickets: [{ id: 't1', title: 'Ticket 1', description: '' }] });
  host.client.emit('start_battle');
  await until(() => serverLobby(lobbyId).gamePhase === 'battle', 'round started');
}

async function vote(lobbyId: string, m: Member, score: number): Promise<void> {
  m.client.emit('submit_score', { score });
  await until(() => inLobby(lobbyId, m.id)?.hasSubmittedScore === true, `${m.name} voted`);
}

describe('remove_player through real sockets', () => {
  it('everybody gets one player_left with the name; a normal leave carries none (D-08)', async () => {
    const { host, lobbyId } = await createLobby();
    const ana = await join(lobbyId, 'Ana');
    const bo = await join(lobbyId, 'Bo');
    const sam = await join(lobbyId, 'Sam');
    const seen = [host, ana, bo].map((m) => record(m.client, 'session:player_left'));
    await goOffline(sam);

    const done = [host, ana, bo].map((m) => next(m.client, 'session:player_left', (d) => d.playerId === sam.id));
    host.client.emit('remove_player', { targetPlayerId: sam.id });
    await Promise.all(done);

    const leftToo = [host, ana].map((m) => next(m.client, 'session:player_left', (d) => d.playerId === bo.id));
    bo.client.emit('leave_lobby');
    await Promise.all(leftToo);

    // Events arrive in order, so a second notice about Sam would be here by now.
    for (const events of seen.slice(0, 2)) {
      expect(events.map((e) => e.playerId)).toEqual([sam.id, bo.id]);
      expect(events[0].removedName).toBe('Sam');
      expect(events[1]).not.toHaveProperty('removedName');
    }
    expect(seen[2].filter((e) => e.playerId === sam.id)).toHaveLength(1);
  });

  it('refuses without changing anybody (SC3)', async () => {
    const a = await createLobby();
    const co = await join(a.lobbyId, 'Cleo');
    const co2 = await join(a.lobbyId, 'Dana');
    const plain = await join(a.lobbyId, 'Olive');
    const sam = await join(a.lobbyId, 'Sam');
    await makeCoHost(a.host, a.lobbyId, co);
    await makeCoHost(a.host, a.lobbyId, co2);
    const b = await createLobby('Zed');
    const away = await join(b.lobbyId, 'Yan');
    const names = (id: string) => serverLobby(id).players.map((p) => p.name).sort();
    const before = [names(a.lobbyId), names(b.lobbyId)];
    const unchanged = () => expect([names(a.lobbyId), names(b.lobbyId)]).toEqual(before);

    // A connected player.
    expect(await refused(a.host, sam.id)).toEqual({ message: 'Sam is back online.', code: 'target_online' });
    unchanged();

    await goOffline(sam);
    await goOffline(co2);
    await goOffline(away);

    // An ordinary player, and a co-host against a co-host.
    expect(await refused(plain, sam.id)).toEqual({ message: 'Only the host or a co-host can do that.' });
    expect(await refused(co, co2.id)).toEqual({ message: 'Only the host can remove a co-host.' });
    unchanged();

    // A player of another lobby is silently "gone" here. The next refusal shows
    // the request before it was handled.
    const errors = record(a.host.client, 'game_error');
    a.host.client.emit('remove_player', { targetPlayerId: away.id });
    await refused(a.host, plain.id);
    expect(errors.map((e) => e.message)).toEqual(['Olive is back online.']);
    unchanged();

    // The Battle fight.
    await addTicketAndStart(a.host, a.lobbyId);
    expect(await refused(a.host, sam.id)).toEqual({ message: "Couldn't remove Sam. Try again." });
    unchanged();
  });

  it('removed first: the old token is answered "removed" (SC4), and the same name gets hero and team back (D-05)', async () => {
    const { host, lobbyId } = await createLobby();
    const sam = await join(lobbyId, 'Sam');
    sam.client.emit('select_avatar', { avatarClass: 'wizard' });
    sam.client.emit('change_own_team', { team: 'qa' });
    await until(() => inLobby(lobbyId, sam.id)?.team === 'qa', 'Sam on QA');
    await makeCoHost(host, lobbyId, sam);
    await goOffline(sam);
    await remove(host, lobbyId, sam);

    const back = await reconnect(sam.token);
    expect(back.response.result).toBe('removed');
    expect(back.syncs).toHaveLength(0);
    expectGoneEverywhere(lobbyId, sam.id);

    const { player } = await sendJoin(back.client, lobbyId, 'Sam');
    expect(player).toMatchObject({ name: 'Sam', avatarClass: 'wizard', team: 'qa', hasSelectedAvatar: true });
    expect(player.id).not.toBe(sam.id);
    expect(serverLobby(lobbyId).coHostIds ?? []).not.toContain(player.id);
    expect(serverLobby(lobbyId).hostId).toBe(host.id);
  });

  it('reconnected first: the removal is refused and the player carries on (SC4)', async () => {
    const { host, lobbyId } = await createLobby();
    const sam = await join(lobbyId, 'Sam');
    await goOffline(sam);

    const back = await reconnect(sam.token);
    expect(back.response.result).toBe('success');

    expect(await refused(host, sam.id)).toEqual({ message: 'Sam is back online.', code: 'target_online' });
    expect(inLobby(lobbyId, sam.id)).toBeDefined();
    expect(serverLobby(lobbyId).offlinePlayerIds ?? []).not.toContain(sam.id);

    back.client.emit('change_own_team', { team: 'qa' });
    await until(() => inLobby(lobbyId, sam.id)?.team === 'qa', 'Sam acts');
  });

  it('reconnect and removal at once end with the player gone or fully back (SC4)', async () => {
    const { host, lobbyId } = await createLobby();

    for (let round = 0; round < 20; round++) {
      const sam = await join(lobbyId, `Sam${round}`);
      await goOffline(sam);
      const client = await connect();
      const answer = next(client, 'reconnect_response');
      // The host hears exactly one of: the player left, or a refusal.
      const verdict = new Promise<'left' | 'refused'>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('the host heard nothing')), 3000);
        const finish = (v: 'left' | 'refused') => {
          clearTimeout(timer);
          host.client.off('session:player_left');
          host.client.off('game_error');
          resolve(v);
        };
        host.client.on('session:player_left', () => finish('left'));
        host.client.on('game_error', () => finish('refused'));
      });

      const sendRemove = () => host.client.emit('remove_player', { targetPlayerId: sam.id });
      const sendReconnect = () => client.emit('reconnect_with_token', { reconnectToken: sam.token });
      for (const send of round % 2 === 0 ? [sendRemove, sendReconnect] : [sendReconnect, sendRemove]) send();

      const [{ result }, heard] = await Promise.all([answer, verdict]);
      if (result === 'success') {
        expect(heard).toBe('refused');
        expect(inLobby(lobbyId, sam.id)).toBeDefined();
        expect(sessionManager.isPlayerDisconnected(sam.id)).toBe(false);
        expect(serverLobby(lobbyId).offlinePlayerIds ?? []).not.toContain(sam.id);
      } else {
        expect(result).toBe('removed');
        expect(heard).toBe('left');
        expectGoneEverywhere(lobbyId, sam.id);
      }
    }
  });
});

describe('removing a player and the vote (SC2)', () => {
  it('Simple with auto-reveal: the removal starts the reveal countdown (D-04)', async () => {
    const { host, lobbyId } = await createLobby();
    const ana = await join(lobbyId, 'Ana');
    const bo = await join(lobbyId, 'Bo');
    host.client.emit('update_game_mode', { gameMode: 'simple' });
    host.client.emit('update_estimation_settings', {
      estimationSettings: { scaleType: 'fibonacci', autoReveal: true, autoAdvance: false },
    });
    await until(() => serverLobby(lobbyId).estimationSettings?.autoReveal === true, 'auto-reveal on');
    await hostVotes(host, lobbyId);
    await addTicketAndStart(host, lobbyId);
    await vote(lobbyId, host, 5);
    await vote(lobbyId, ana, 5);

    const countdowns = record(host.client, 'estimation:reveal_countdown');
    const offlineSince = Date.now();
    await goOffline(bo);
    // Simple still waits for Bo.
    expect(serverLobby(lobbyId).revealCountdown).toBeFalsy();
    expect(countdowns).toHaveLength(0);

    const started = next(host.client, 'estimation:reveal_countdown', (d) => d.remainingMs !== null);
    await remove(host, lobbyId, bo);
    await started;
    expect(Date.now() - offlineSince).toBeLessThan(15_000);
  });

  it('discussion: removing the only dissenter makes the team agree', async () => {
    const { host, lobbyId } = await createLobby();
    const ana = await join(lobbyId, 'Ana');
    await hostVotes(host, lobbyId);
    await addTicketAndStart(host, lobbyId);
    await vote(lobbyId, host, 5);
    ana.client.emit('submit_score', { score: 8 });
    await until(() => serverLobby(lobbyId).gamePhase === 'discussion', 'discussion');
    await goOffline(ana);

    const agreed = next(
      host.client,
      'estimation:discussion_status',
      (d) => d.teamStatuses.developers.status === 'agreed',
    );
    await remove(host, lobbyId, ana);
    expect((await agreed).teamStatuses.developers).toMatchObject({ value: 5, votedValues: [5] });
    expect(serverLobby(lobbyId).players.map((p) => p.currentScore)).toEqual([5]);
  });
});
