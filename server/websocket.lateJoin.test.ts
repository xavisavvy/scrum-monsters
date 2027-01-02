// @vitest-environment node
/**
 * Joining a lobby mid-battle through real sockets: join_lobby, change_own_team,
 * assign_team and reconnect_with_token against the live combat state.
 */
import { createServer, type Server as HTTPServer } from 'http';
import type { AddressInfo } from 'net';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { io as ioc, type Socket as ClientSocket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '../shared/gameEvents';
import { setupWebSocket } from './websocket';
import { combatManager, itemManager, sessionManager } from './domains';

type Client = ClientSocket<ServerToClientEvents, ClientToServerEvents>;

let httpServer: HTTPServer;
let cleanup: () => void;
let closeIo: () => Promise<void>;
let url = '';
const clients: Client[] = [];
const lobbies: string[] = [];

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
  for (const id of lobbies.splice(0)) combatManager.cleanupLobby(id);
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

async function join(lobbyId: string, playerName: string) {
  const client = await connect();
  const sync = next(client, 'lobby_sync');
  const full = next(client, 'system:full_state');
  client.emit('join_lobby', { lobbyId, playerName });
  const { yourPlayer, reconnectToken } = await sync;
  return { client, id: yourPlayer.id, reconnectToken, fullLobby: (await full).lobby };
}

/** A lobby with its host and one spectator, in the fight for its first ticket. */
async function startFight() {
  const host = await connect();
  const created = next(host, 'lobby_created');
  host.emit('create_lobby', { lobbyName: 'L', hostName: 'Host' });
  const { lobby } = await created;
  lobbies.push(lobby.id);

  const voting = next(host, 'session:team_changed');
  host.emit('change_own_team', { team: 'developers' });
  await voting;

  const watcher = await join(lobby.id, 'Watcher');
  const moved = next(host, 'session:team_changed');
  watcher.client.emit('change_own_team', { team: 'spectators' });
  await moved;

  const started = next(host, 'battle_started');
  host.emit('add_tickets', { tickets: [{ id: 't1', title: 'T1', description: '' }] });
  host.emit('start_battle');
  await started;
  return { host, hostId: lobby.hostId, lobbyId: lobby.id, watcher };
}

const fighter = (lobbyId: string, id: string) => combatManager.getCombatState(lobbyId)!.players.get(id);

describe('joining a battle that is already running (socket level)', () => {
  it('puts the joiner in the fight, tells everyone, and lets them act', async () => {
    const { host, lobbyId, watcher } = await startFight();
    const maxHp = combatManager.getCombatState(lobbyId)!.boss!.maxHp;
    const told = [next(host, 'combat:player_joined_fight'), next(watcher.client, 'combat:player_joined_fight')];

    const late = await join(lobbyId, 'Late');

    for (const event of await Promise.all(told)) {
      expect(event).toMatchObject({ playerId: late.id, hp: 100, maxHp: 100 });
    }
    expect(late.fullLobby.playerCombatStates[late.id]).toMatchObject({ hp: 100, maxHp: 100, isDowned: false });
    expect(combatManager.getCombatState(lobbyId)!.boss!.maxHp).toBe(maxHp);

    const hit = next(host, 'combat:boss_damaged');
    late.client.emit('attack_boss', { damage: 1 });
    expect((await hit).playerId).toBe(late.id);

    // A new player has no mastery; unlocking is not what this test is about.
    const unlocked = vi.spyOn(combatManager, 'canUseClassAbility').mockReturnValue(true);
    const used = next(host, 'ability:used');
    late.client.emit('use_ability', { abilityId: 'warrior_shield_bash' });
    expect((await used).playerId).toBe(late.id);
    unlocked.mockRestore();

    // A fixed item: some others are refused when they would do nothing.
    itemManager.awardItem(lobbyId, late.id, 'bomb');
    expect(itemManager.useItem(lobbyId, late.id, 'bomb')).toEqual({ success: true });
  });

  it('puts a spectator who picks a team in the fight', async () => {
    const { host, lobbyId, watcher } = await startFight();
    const told = next(host, 'combat:player_joined_fight');
    watcher.client.emit('change_own_team', { team: 'qa' });
    expect(await told).toMatchObject({ playerId: watcher.id, hp: 100 });
    expect(combatManager.getCombatState(lobbyId)!.minions.has(watcher.id)).toBe(false);
  });

  it('does the same when the host moves them', async () => {
    const { host, lobbyId, watcher } = await startFight();
    const told = next(watcher.client, 'combat:player_joined_fight');
    host.emit('assign_team', { playerId: watcher.id, team: 'developers' });
    expect(await told).toMatchObject({ playerId: watcher.id, hp: 100 });
    expect(fighter(lobbyId, watcher.id)?.combatState).toBe('fighting');
    expect(combatManager.getCombatState(lobbyId)!.minions.has(watcher.id)).toBe(false);
  });

  it('a token reconnect keeps the HP the late joiner had', async () => {
    const { lobbyId } = await startFight();
    const late = await join(lobbyId, 'Late');
    combatManager.applyDamageToPlayer(lobbyId, late.id, 35);
    const before = fighter(lobbyId, late.id);

    late.client.disconnect();
    await expect.poll(() => sessionManager.isPlayerDisconnected(late.id)).toBe(true);
    const back = await connect();
    const full = next(back, 'system:full_state');
    back.emit('reconnect_with_token', { reconnectToken: late.reconnectToken });

    expect((await full).lobby.playerCombatStates[late.id].hp).toBe(65);
    expect(fighter(lobbyId, late.id)).toBe(before);
    expect(before!.hp).toBe(65);
  });
});
