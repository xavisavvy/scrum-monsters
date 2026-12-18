/**
 * Shared integration harness for the estimation flow (Phase 53-01).
 *
 * Builds real lobbies through the real SessionManager, wires the real
 * singletons into the extracted estimation handlers' deps, and records every
 * wire event (io.to(room).emit) in order.
 *
 * Wire capture goes through the real ClientEventEmitter bridged to a fake io.
 * `initializeClientEventEmitter` is a first-call-wins singleton, so this
 * module must be the first initialiser in the test worker: importing it is
 * enough (it initialises at module load). Test files that use the harness must
 * not initialise the emitter through another path first.
 *
 * Later plans change handler dependencies in ONE place: buildEstimationDeps().
 */

import type { Server } from 'socket.io';
import type { Lobby, TeamType, TimerSettings, EstimationSettings } from '../../shared/gameEvents';
import type { GameMode } from '../../shared/gameMode';
import { gameState } from '../gameState';
import {
  combatManager,
  estimationManager,
  eventBus,
  getClientEventEmitter,
  initializeClientEventEmitter,
  sessionManager,
} from '../domains/index';
import type { EstimationHandlerDeps } from '../websocket.handlers';
import { makeMockSocket } from './makeMockSocket';

export interface WireEvent {
  room: string;
  event: string;
  payload: unknown;
}

export interface EstimationHarness {
  lobby: Lobby;
  hostId: string;
  ids: Record<string, string>;
  deps: EstimationHandlerDeps;
  wire: WireEvent[];
  socketFor(playerId: string): ReturnType<typeof makeMockSocket>;
  join(name: string): string;
  setTeam(playerId: string, team: TeamType): void;
  dispose(): void;
}

// Every io.to(room).emit across the worker, in order. Each harness exposes a
// live view filtered to its own lobby room.
const allWire: WireEvent[] = [];

const fakeIo = {
  to: (room: string) => ({
    emit: (event: string, payload?: unknown) => {
      allWire.push({ room, event, payload });
      return true;
    },
  }),
} as unknown as Server;

initializeClientEventEmitter(fakeIo);

/** The ONE place later plans edit when handler dependencies change. */
export function buildEstimationDeps(): EstimationHandlerDeps {
  return {
    gameState,
    estimationManager,
    sessionManager,
    eventBus,
    emitFineGrained: (lobbyId, event, data) => {
      getClientEventEmitter()?.emitFineGrained(lobbyId, event, data);
    },
    io: fakeIo,
  };
}

export function createEstimationHarness(opts: {
  host: { name: string; team: TeamType };
  players?: Array<{ name: string; team: TeamType }>;
  ticketCount?: number;
  timerSettings?: TimerSettings;
  estimationSettings?: Partial<EstimationSettings>;
  gameMode?: GameMode;
}): EstimationHarness {
  const lobby = sessionManager.createLobby(
    opts.host.name,
    `Characterization ${Math.random().toString(36).slice(2, 8)}`,
    opts.gameMode ? { gameMode: opts.gameMode } : undefined,
  );
  const hostId = lobby.hostId;
  const ids: Record<string, string> = { [opts.host.name]: hostId };

  const sync = (playerId: string) => gameState.syncPlayerToLobby(playerId, lobby);
  const setTeam = (playerId: string, team: TeamType) => {
    sessionManager.changeOwnTeam(playerId, team);
  };

  setTeam(hostId, opts.host.team);
  sync(hostId);

  for (const p of opts.players ?? []) {
    const { player } = sessionManager.joinLobby(lobby.id, p.name);
    ids[p.name] = player.id;
    setTeam(player.id, p.team);
    sync(player.id);
  }

  const ticketCount = opts.ticketCount ?? 2;
  lobby.tickets = Array.from({ length: ticketCount }, (_, i) => ({
    id: `t${i + 1}`,
    title: `Ticket ${i + 1}`,
    description: `Characterization ticket ${i + 1}`,
  }));
  if (opts.timerSettings) lobby.timerSettings = opts.timerSettings;
  if (opts.estimationSettings) {
    lobby.estimationSettings = {
      ...(lobby.estimationSettings ?? {}),
      ...opts.estimationSettings,
    } as EstimationSettings;
  }

  const wire: WireEvent[] = [];
  const syncWire = (): WireEvent[] => {
    wire.length = 0;
    wire.push(...allWire.filter((w) => w.room === lobby.id));
    return wire;
  };
  // Keep `wire` live: a Proxy would be overkill, so refresh on every access.
  const liveWire = new Proxy(wire, {
    get(target, prop, receiver) {
      syncWire();
      return Reflect.get(target, prop, receiver);
    },
  });

  return {
    lobby,
    hostId,
    ids,
    deps: buildEstimationDeps(),
    wire: liveWire,
    socketFor(playerId: string) {
      const m = makeMockSocket();
      m.socket.data.playerId = playerId;
      m.socket.data.lobbyId = lobby.id;
      return m;
    },
    join(name: string) {
      const { player } = sessionManager.joinLobby(lobby.id, name);
      ids[name] = player.id;
      sync(player.id);
      return player.id;
    },
    setTeam,
    dispose() {
      combatManager.cleanupLobby(lobby.id);
      estimationManager.cleanupLobby(lobby.id);
      for (const p of [...lobby.players]) {
        sessionManager.removePlayer(p.id);
      }
      for (let i = allWire.length - 1; i >= 0; i--) {
        if (allWire[i].room === lobby.id) allWire.splice(i, 1);
      }
      wire.length = 0;
    },
  };
}
