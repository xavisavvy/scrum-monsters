// @vitest-environment node
/**
 * Items over real sockets (Phase 60): use_item and its refusals, Supply Drop, and what a
 * rejoining socket is sent again (item counts and running ability cooldowns).
 */
import { createServer, type Server as HTTPServer } from 'http';
import type { AddressInfo } from 'net';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { io as ioc, type Socket as ClientSocket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '../shared/gameEvents';
import { ITEM_REFUSALS, ITEM_REFUSED_CODE } from '../shared/itemCopy';
import { ITEM_ORDER, MAX_ITEMS_PER_TYPE } from '../shared/itemTypes';
import { setupWebSocket } from './websocket';
import {
  abilityManager,
  classMasteryManager,
  combatManager,
  getClientEventEmitter,
  itemManager,
  sessionManager,
} from './domains';

type Client = ClientSocket<ServerToClientEvents, ClientToServerEvents>;
type Received = { event: string; data: any };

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
  for (const id of lobbies.splice(0)) combatManager.stopAttackLoops(id);
  for (const c of clients.splice(0)) c.disconnect();
  vi.restoreAllMocks();
});

afterAll(async () => {
  cleanup();
  await closeIo();
});

const settle = (ms = 150) => new Promise((r) => setTimeout(r, ms));

/** A connected socket that records everything it is sent. */
async function connect(): Promise<{ client: Client; received: Received[] }> {
  const client: Client = ioc(url, { transports: ['websocket'], forceNew: true, reconnection: false });
  clients.push(client);
  const received: Received[] = [];
  client.onAny((event: string, data: unknown) => received.push({ event, data }));
  await new Promise<void>((resolve, reject) => {
    client.once('connect', () => resolve());
    client.once('connect_error', reject);
  });
  return { client, received };
}

type Seat = Awaited<ReturnType<typeof connect>> & { id: string; token: string };

const of = (seat: { received: Received[] }, event: string) =>
  seat.received.filter((r) => r.event === event).map((r) => r.data);

async function waitFor(seat: { received: Received[] }, event: string): Promise<any> {
  for (let i = 0; i < 300; i++) {
    const [first] = of(seat, event);
    if (first) return first;
    await settle(10);
  }
  throw new Error(`timed out waiting for ${event}`);
}

async function host(gameMode: 'battle' | 'simple' = 'battle'): Promise<Seat & { lobbyId: string }> {
  const seat = await connect();
  seat.client.emit('create_lobby', { lobbyName: 'Items', hostName: 'Hosty', initialSettings: { gameMode } });
  const sync = await waitFor(seat, 'lobby_sync');
  lobbies.push(sync.lobby.id);
  seat.client.emit('change_own_team', { team: 'developers' });
  return { ...seat, id: sync.yourPlayer.id, token: sync.reconnectToken, lobbyId: sync.lobby.id };
}

async function join(lobbyId: string, playerName: string): Promise<Seat> {
  const seat = await connect();
  seat.client.emit('join_lobby', { lobbyId, playerName });
  const sync = await waitFor(seat, 'lobby_sync');
  seat.client.emit('change_own_team', { team: 'developers' });
  return { ...seat, id: sync.yourPlayer.id, token: sync.reconnectToken };
}

/** Host, Ann and Bob in a running fight, with the boss standing still. */
async function battle(hostAvatar?: 'artificer') {
  const caster = await host();
  const ann = await join(caster.lobbyId, 'Ann');
  const bob = await join(caster.lobbyId, 'Bob');
  await settle();
  const lobby = sessionManager.getLobby(caster.lobbyId)!;
  if (hostAvatar) lobby.players.find((p) => p.id === caster.id)!.avatar = hostAvatar;
  caster.client.emit('add_tickets', { tickets: [{ id: 'T-1', title: 'One', description: 'd' }] });
  await settle();
  caster.client.emit('start_battle');
  await waitFor(caster, 'battle_started');
  combatManager.stopAttackLoops(caster.lobbyId);
  await settle();
  const seats = [caster, ann, bob];
  const clear = () => seats.forEach((s) => s.received.splice(0));
  clear();
  return { lobbyId: caster.lobbyId, caster, ann, bob, clear };
}

const counts = (lobbyId: string, playerId: string) =>
  Object.fromEntries(itemManager.getInventory(lobbyId, playerId));

const bossHp = (lobbyId: string) => combatManager.getCombatState(lobbyId)!.boss!.hp;

describe('use_item over the wire', () => {
  it('answers a refused item with one coded error and keeps the item', async () => {
    const { lobbyId, caster } = await battle();
    itemManager.awardItem(lobbyId, caster.id, 'heal_potion');

    caster.client.emit('use_item', { itemType: 'heal_potion' });
    await settle();

    expect(of(caster, 'game_error')).toEqual([{ message: ITEM_REFUSALS.hpFull, code: ITEM_REFUSED_CODE }]);
    expect(counts(lobbyId, caster.id)).toEqual({ heal_potion: 1 });
  });

  it('says items only work during a battle, with the same code', async () => {
    const caster = await host();
    itemManager.awardItem(caster.lobbyId, caster.id, 'bomb');

    caster.client.emit('use_item', { itemType: 'bomb' });
    await settle();

    expect(of(caster, 'game_error')).toEqual([{ message: ITEM_REFUSALS.notInBattle, code: ITEM_REFUSED_CODE }]);
    expect(counts(caster.lobbyId, caster.id)).toEqual({ bomb: 1 });
  });

  it.each(['toString', '__proto__', 'nope'])('rejects the item type %s before ItemManager sees it', async (itemType) => {
    const { caster } = await battle();
    const useItem = vi.spyOn(itemManager, 'useItem');

    caster.client.emit('use_item', { itemType: itemType as never });
    await settle();

    expect(useItem).not.toHaveBeenCalled();
    expect(of(caster, 'game_error')).toEqual([
      { message: `Unknown item type: ${itemType}`, code: ITEM_REFUSED_CODE },
    ]);
  });

  it('ignores extra fields such as a target or a damage number', async () => {
    const { lobbyId, caster, ann } = await battle();
    itemManager.awardItem(lobbyId, caster.id, 'bomb');
    itemManager.awardItem(lobbyId, caster.id, 'bomb');
    const start = bossHp(lobbyId);

    caster.client.emit('use_item', { itemType: 'bomb' });
    await settle();
    const plain = start - bossHp(lobbyId);
    caster.client.emit('use_item', { itemType: 'bomb', targetId: ann.id, playerId: ann.id, damage: 999999 } as never);
    await settle();

    expect(plain).toBeGreaterThan(0);
    expect(start - bossHp(lobbyId)).toBe(2 * plain);
    expect(of(caster, 'item:effect_applied').map((d) => [d.playerId, d.targetIds, d.value])).toEqual([
      [caster.id, [caster.id], plain],
      [caster.id, [caster.id], plain],
    ]);
  });
});

describe('Supply Drop over the wire', () => {
  const unlock = () =>
    vi.spyOn(classMasteryManager, 'getUnlockedAbilities').mockReturnValue(['class_ability_2']);

  it('awards three items that name the caster', async () => {
    unlock();
    const { caster, ann, bob } = await battle('artificer');

    caster.client.emit('use_ability', { abilityId: 'artificer_supply_drop' });
    await settle();

    const awards = of(caster, 'item:awarded');
    expect(awards.map((a) => a.playerId).sort()).toEqual([caster.id, ann.id, bob.id].sort());
    expect(awards.map((a) => a.fromPlayerId)).toEqual([caster.id, caster.id, caster.id]);
    expect(of(caster, 'game_error')).toEqual([]);
  });

  it('with full bags sends the sentence once and starts no cooldown', async () => {
    unlock();
    const { lobbyId, caster, ann, bob } = await battle('artificer');
    const full = Object.fromEntries(ITEM_ORDER.map((type) => [type, MAX_ITEMS_PER_TYPE]));
    for (const seat of [caster, ann, bob]) itemManager.topUp(lobbyId, seat.id, full);
    await settle();
    caster.received.splice(0);

    caster.client.emit('use_ability', { abilityId: 'artificer_supply_drop' });
    await settle();

    expect(of(caster, 'game_error')).toEqual([{ message: ITEM_REFUSALS.bagsFull }]);
    expect(of(caster, 'ability:cooldown_started')).toEqual([]);
    expect(abilityManager.getActiveCooldowns(lobbyId, caster.id)).toEqual([]);
  });
});

/** Join again on a new socket as the same player: by token after a disconnect. */
async function reconnect(seat: Seat): Promise<Awaited<ReturnType<typeof connect>>> {
  seat.client.disconnect();
  for (let i = 0; i < 100 && !sessionManager.isPlayerDisconnected(seat.id); i++) await settle(10);
  const back = await connect();
  back.client.emit('reconnect_with_token', { reconnectToken: seat.token });
  await waitFor(back, 'reconnect_response');
  await settle();
  return back;
}

/** The order of what the socket was sent, limited to these events. */
const order = (seat: { received: Received[] }, ...events: string[]) =>
  seat.received.map((r) => r.event).filter((e) => events.includes(e));

describe('the inventory is sent again', () => {
  it('to the joining socket only, after the full state, empty for a new player', async () => {
    const caster = await host();
    itemManager.awardItem(caster.lobbyId, caster.id, 'bomb');
    await settle();
    caster.received.splice(0);

    const ann = await join(caster.lobbyId, 'Ann');
    await settle();

    expect(of(ann, 'item:inventory')).toEqual([{ playerId: ann.id, counts: {} }]);
    expect(order(ann, 'system:full_state', 'item:inventory')).toEqual(['system:full_state', 'item:inventory']);
    expect(of(caster, 'item:inventory')).toEqual([]);
  });

  it("with the player's counts when a same-name join returns the existing player", async () => {
    const { lobbyId, caster, ann, bob } = await battle();
    itemManager.awardItem(lobbyId, ann.id, 'shield');
    await settle();
    ann.received.splice(0);

    ann.client.emit('join_lobby', { lobbyId, playerName: 'Ann' });
    await settle();

    expect(of(ann, 'item:inventory')).toEqual([{ playerId: ann.id, counts: { shield: 1 } }]);
    expect(of(caster, 'item:inventory')).toEqual([]);
    expect(of(bob, 'item:inventory')).toEqual([]);
  });

  it('on a token reconnect, to that socket only', async () => {
    const { lobbyId, caster, ann } = await battle();
    itemManager.awardItem(lobbyId, ann.id, 'cleanse');

    const back = await reconnect(ann);

    expect(of(back, 'item:inventory')).toEqual([{ playerId: ann.id, counts: { cleanse: 1 } }]);
    expect(order(back, 'system:full_state', 'item:inventory')).toEqual(['system:full_state', 'item:inventory']);
    expect(of(caster, 'item:inventory')).toEqual([]);
  });

  it('when request_missed_events is answered with the full state', async () => {
    const { lobbyId, caster, ann } = await battle();
    itemManager.awardItem(lobbyId, ann.id, 'bomb');
    await settle();
    ann.received.splice(0);
    vi.spyOn(getClientEventEmitter(), 'getMissedEvents').mockReturnValueOnce(null);

    ann.client.emit('request_missed_events', { lastSeq: 0 });
    await settle();

    expect(order(ann, 'system:full_state', 'item:inventory')).toEqual(['system:full_state', 'item:inventory']);
    expect(of(ann, 'item:inventory')).toEqual([{ playerId: ann.id, counts: { bomb: 1 } }]);
    expect(of(caster, 'item:inventory')).toEqual([]);
  });

  it('never in a Simple lobby', async () => {
    const caster = await host('simple');
    const ann = await join(caster.lobbyId, 'Ann');
    const back = await reconnect(ann);
    vi.spyOn(getClientEventEmitter(), 'getMissedEvents').mockReturnValueOnce(null);
    back.client.emit('request_missed_events', { lastSeq: 0 });
    await settle();

    for (const seat of [caster, ann, back]) {
      expect(seat.received.filter((r) => /^(item|ability):/.test(r.event))).toEqual([]);
    }
  });
});

describe('class mastery is sent again', () => {
  it("a guest's own session mastery, to that socket only", async () => {
    const { lobbyId, caster, ann } = await battle('artificer');
    vi.spyOn(classMasteryManager, 'getAllMasteryData').mockImplementation((lobby, player): ReturnType<typeof classMasteryManager.getAllMasteryData> =>
      lobby === lobbyId && player === caster.id ? { artificer: { classXP: 1200, currentTier: 'Expert' } } : {});
    const back = await reconnect(caster);
    expect(await waitFor(back, 'class_mastery:sync')).toMatchObject({
      playerId: caster.id,
      masteryData: { artificer: { classXP: 1200, currentTier: 'Expert' } },
    });
    await settle();
    expect(of(back, 'class_mastery:sync')).toHaveLength(1);
    expect(of(ann, 'class_mastery:sync')).toEqual([]);
  });

  it('sends nothing for a player who has none', async () => {
    const { ann } = await battle();
    vi.spyOn(classMasteryManager, 'getAllMasteryData').mockReturnValue({});
    const back = await reconnect(ann);
    await waitFor(back, 'item:inventory');
    expect(of(back, 'class_mastery:sync')).toEqual([]);
  });
});

describe('running cooldowns are sent again', () => {
  /** Ann cools one ability down and Bob another; returns Ann's expiry. */
  async function cooling() {
    vi.spyOn(classMasteryManager, 'getUnlockedAbilities').mockReturnValue(['class_ability_1', 'class_ability_2']);
    const fight = await battle();
    const players = sessionManager.getLobby(fight.lobbyId)!.players;
    players.find((p) => p.id === fight.ann.id)!.avatar = 'artificer';
    players.find((p) => p.id === fight.bob.id)!.avatar = 'artificer';
    fight.ann.client.emit('use_ability', { abilityId: 'artificer_weak_point' });
    fight.bob.client.emit('use_ability', { abilityId: 'artificer_supply_drop' });
    await settle();
    const [own] = abilityManager.getActiveCooldowns(fight.lobbyId, fight.ann.id);
    expect(own.abilityId).toBe('artificer_weak_point');
    fight.clear();
    return { ...fight, expiresAt: own.expiresAt };
  }

  it("the player's own only, with the time left, before the inventory, to that socket only", async () => {
    const { caster, ann, bob, expiresAt } = await cooling();

    const back = await reconnect(ann);

    const sent = of(back, 'ability:cooldown_started');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ playerId: ann.id, abilityId: 'artificer_weak_point', expiresAt });
    expect(sent[0].durationMs).toBeGreaterThan(0);
    expect(sent[0].durationMs).toBeLessThan(20000);
    // A seq the client already has from the full state, so it opens no gap.
    expect(sent[0].seq).toBeLessThanOrEqual(of(back, 'system:full_state')[0].seq);
    expect(order(back, 'system:full_state', 'ability:cooldown_started', 'item:inventory')).toEqual([
      'system:full_state', 'ability:cooldown_started', 'item:inventory',
    ]);
    expect(of(back, 'ability:used')).toEqual([]);
    expect(of(caster, 'ability:cooldown_started')).toEqual([]);
    expect(of(bob, 'ability:cooldown_started')).toEqual([]);
  });

  it('leaves out an expired one', async () => {
    const { ann, expiresAt } = await cooling();
    const now = Date.now;
    vi.spyOn(Date, 'now').mockImplementation(() => now() + (expiresAt - now()) + 1);

    ann.client.emit('join_lobby', { lobbyId: lobbies[0], playerName: 'Ann' });
    await settle();

    expect(of(ann, 'item:inventory')).toHaveLength(1);
    expect(of(ann, 'ability:cooldown_started')).toEqual([]);
  });

  it('is not sent outside a battle, where the client keeps none', async () => {
    const { lobbyId, ann } = await cooling();
    sessionManager.getLobby(lobbyId)!.gamePhase = 'next_level';

    ann.client.emit('join_lobby', { lobbyId, playerName: 'Ann' });
    await settle();

    expect(of(ann, 'item:inventory')).toHaveLength(1);
    expect(of(ann, 'ability:cooldown_started')).toEqual([]);
  });
});
