// @vitest-environment node
/**
 * Throw opt-out privacy contract (Phase 58, D-08 / D-21).
 *
 * Real sockets, real server, every payload captured. An opted-out target must be
 * impossible to tell apart from a target at the hit limit, and no client may
 * ever be sent anything that names the opt-out.
 */
import { createServer, type Server as HTTPServer } from 'http';
import type { AddressInfo } from 'net';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { io as ioc, type Socket as ClientSocket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '../shared/gameEvents';
import { THROW_RULES } from '../shared/throwableTypes';
import { setupWebSocket } from './websocket';
import { sessionManager } from './domains';

type Client = ClientSocket<ServerToClientEvents, ClientToServerEvents>;
type Captured = { client: string; event: string; json: string };
type Seat = { client: Client; id: string; label: string; token: string };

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

/** Connect a client; with a sink, everything it ever receives is recorded. */
async function connect(label: string, sink?: Captured[]): Promise<Client> {
  const c: Client = ioc(url, { transports: ['websocket'], forceNew: true, reconnection: false });
  clients.push(c);
  if (sink) {
    c.onAny((event: string, ...args: unknown[]) => {
      sink.push({ client: label, event, json: JSON.stringify(args) });
    });
  }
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

const settle = (ms = 150) => new Promise((r) => setTimeout(r, ms));

async function join(lobbyId: string, label: string, sink: Captured[]): Promise<Seat> {
  const client = await connect(label, sink);
  const joined = next(client, 'lobby_joined');
  const sync = next(client, 'lobby_sync');
  client.emit('join_lobby', { lobbyId, playerName: label });
  const { player } = await joined;
  return { client, id: player.id, label, token: (await sync).reconnectToken };
}

/** A one-ticket Simple lobby with two voters who have voted and `spectators` throwers. */
async function setupRound(spectators: string[]) {
  const sink: Captured[] = [];
  const host = await connect('host', sink);
  const created = next(host, 'lobby_created');
  host.emit('create_lobby', { lobbyName: 'Throws', hostName: 'host', initialSettings: { gameMode: 'simple' } });
  const lobbyId = (await created).lobby.id;
  host.emit('change_own_team', { team: 'spectators' });

  const ann = await join(lobbyId, 'ann', sink);
  const bob = await join(lobbyId, 'bob', sink);
  const throwers: Seat[] = [];
  for (const label of spectators) {
    const seat = await join(lobbyId, label, sink);
    seat.client.emit('change_own_team', { team: 'spectators' });
    throwers.push(seat);
  }

  host.emit('add_tickets', { tickets: [{ id: 'T-1', title: 'One', description: 'd' }] });
  await settle();
  const battle = next(host, 'battle_started');
  host.emit('start_battle');
  await battle;
  ann.client.emit('submit_score', { score: 8 });
  bob.client.emit('submit_score', { score: 8 });
  await settle(300);
  expect(sessionManager.getLobby(lobbyId)!.gamePhase).toBe('battle');

  return { sink, lobbyId, host, ann, bob, throwers };
}

/** Throw, then return everything any client received because of it. */
async function throwAt(sink: Captured[], from: Seat, targetId: string): Promise<Captured[]> {
  const start = sink.length;
  from.client.emit('throw_item', { targetId, throwableId: 'tomato' });
  await settle();
  return sink.slice(start);
}

async function setPreference(seat: Seat, allowThrows: boolean): Promise<void> {
  seat.client.emit('set_throw_preference', { allowThrows });
  await settle();
}

async function tokenReconnect(lobbyId: string, seat: Seat, sink: Captured[]): Promise<Seat> {
  seat.client.disconnect();
  for (let i = 0; i < 100 && !sessionManager.isPlayerDisconnected(seat.id); i++) await settle(10);
  expect(sessionManager.getLobby(lobbyId)!.offlinePlayerIds).toContain(seat.id);
  const label = `${seat.label}-back`;
  const client = await connect(label, sink);
  const response = next(client, 'reconnect_response');
  client.emit('reconnect_with_token', { reconnectToken: seat.token });
  const result = await response;
  expect(result.result).toBe('success');
  await settle();
  return { client, id: seat.id, label, token: result.lobbySync!.reconnectToken };
}

/** The whole answer to a refused throw: one event, to the thrower, and nothing to anyone else. */
function expectMissOnly(events: Captured[], thrower: Seat, targetId: string): string {
  expect(events.map((e) => `${e.client}:${e.event}`)).toEqual([`${thrower.label}:simple:throw_missed`]);
  expect(JSON.parse(events[0].json)).toEqual([{ targetId, throwableId: 'tomato' }]);
  return events[0].json;
}

const OPT_OUT = /allowThrows|opt(ed)?[-_ ]?out|set_throw_preference/i;

describe('throw opt-out privacy (real sockets)', () => {
  it('answers an opted-out target exactly like the hit limit and never mentions the opt-out', async () => {
    const hitters = ['hit1', 'hit2', 'hit3', 'hit4', 'hit5'];
    const { sink, lobbyId, host, ann, bob, throwers } = await setupRound([
      ...hitters,
      'probe1',
      'probe2',
      'probe3',
      'probe4',
      'sixth',
    ]);
    const hit = throwers.slice(0, hitters.length);
    const [probe1, probe2, probe3, probe4, sixth] = throwers.slice(hitters.length);

    // Voting: ann stays opted out for the whole session.
    await setPreference(ann, false);
    expectMissOnly(await throwAt(sink, probe1, ann.id), probe1, ann.id);

    // The same target and item, refused once for each cause.
    await setPreference(bob, false);
    const optedOutMiss = expectMissOnly(await throwAt(sink, probe2, bob.id), probe2, bob.id);
    await setPreference(bob, true);
    for (const thrower of hit) {
      const events = await throwAt(sink, thrower, bob.id);
      expect(new Set(events.map((e) => e.event))).toEqual(new Set(['simple:item_thrown']));
    }
    expect(hit).toHaveLength(THROW_RULES.hitLimit);
    const limitMiss = expectMissOnly(await throwAt(sink, sixth, bob.id), sixth, bob.id);
    expect(limitMiss).toBe(optedOutMiss);

    // A late joiner's lobby_sync and full state.
    await join(lobbyId, 'late', sink);
    await settle();

    // A reload keeps the opt-out on the server, before the client sends it again.
    const annBack = await tokenReconnect(lobbyId, ann, sink);
    expectMissOnly(await throwAt(sink, probe3, annBack.id), probe3, annBack.id);
    const probe1Back = await tokenReconnect(lobbyId, probe1, sink);

    // Reveal: the flip lock ignores everyone alike.
    const revealed = next(host, 'estimation:votes_revealed');
    host.emit('force_reveal');
    await revealed;
    await settle(300);
    expect(await throwAt(sink, probe4, annBack.id)).toEqual([]);

    // Discussion, once the cards have flipped.
    await settle(THROW_RULES.flipLockMs);
    expect(sessionManager.getLobby(lobbyId)!.gamePhase).toBe('discussion');
    expectMissOnly(await throwAt(sink, sixth, annBack.id), sixth, annBack.id);

    // The end summary, and its re-send on a reload. Refused throws don't count.
    const summary = next(host, 'stats:session_summary');
    host.emit('advancePhaseNow', { lobbyId, playerId: sessionManager.getLobby(lobbyId)!.hostId });
    expect((await summary).throwTitle).toEqual({ names: ['bob'], count: THROW_RULES.hitLimit });
    const again = await tokenReconnect(lobbyId, probe1Back, sink);
    const resent = sink.filter((e) => e.client === again.label && e.event === 'stats:session_summary');
    expect(resent).toHaveLength(1);
    expect(JSON.parse(resent[0].json)[0].throwTitle).toEqual({ names: ['bob'], count: THROW_RULES.hitLimit });

    // Only the throwers who were refused ever heard about a miss.
    expect(sink.filter((e) => e.event === 'simple:throw_missed').map((e) => e.client)).toEqual([
      'probe1',
      'probe2',
      'sixth',
      'probe3',
      'sixth',
    ]);
    const offenders = sink.filter((e) => OPT_OUT.test(`${e.event} ${e.json}`));
    expect(offenders.map((e) => `${e.client}:${e.event}`)).toEqual([]);

    // Sanity: the scan saw the traffic it claims to cover.
    const seen = new Set(sink.map((e) => e.event));
    for (const event of [
      'simple:item_thrown',
      'lobby_sync',
      'system:full_state',
      'reconnect_response',
      'estimation:votes_revealed',
      'stats:session_summary',
    ]) {
      expect(seen, event).toContain(event);
    }
    expect(sink.some((e) => e.client === 'late' && e.event === 'lobby_sync')).toBe(true);
  }, 30_000);

  it('lets a throw at a player in another lobby reach nobody', async () => {
    const here = await setupRound(['thrower']);
    const there = await setupRound([]);
    const [thrower] = here.throwers;
    const otherStart = there.sink.length;

    expect(await throwAt(here.sink, thrower, there.ann.id)).toEqual([]);
    expect(there.sink.slice(otherStart)).toEqual([]);
  }, 30_000);
});
