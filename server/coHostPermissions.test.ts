/**
 * Co-host permission matrix (55.1-19, D-16 / D-17).
 * Host and co-hosts may run the round; ordinary players and removed co-hosts are refused.
 */
import { describe, it, expect, vi } from 'vitest';
import { GameStateManager } from './gameState';
import { EstimationManager, type EstimationManagerDeps } from './domains/EstimationManager';
import { ScopedEventBus } from './events/ScopedEventBus';
import { handleStartBattle, handleProceedNextLevel, type EstimationHandlerDeps } from './websocket.handlers';
import { makeMockSocket } from './test/makeMockSocket';
import type { Lobby } from '../shared/gameEvents';
import { BATTLE_ESTIMATION_RULES } from './domains/modes/estimationRules';

type Actor = 'host' | 'cohost' | 'player' | 'removed';
const ACTORS: Record<Actor, string> = { host: 'host', cohost: 'co', player: 'p2', removed: 'gone' };

function makeLobby(phase = 'lobby'): Lobby {
  const mk = (id: string, team: string, isHost = false) => ({
    id, name: id, team, isHost, avatar: 'warrior', avatarClass: 'warrior', level: 1,
    hasSubmittedScore: team !== 'spectators', currentScore: 5,
  });
  const players = [mk('host', 'developers', true), mk('co', 'qa'), mk('p2', 'developers'), mk('gone', 'qa')];
  return {
    id: 'L1', name: 'l', hostId: 'host', coHostIds: ['co'],
    players,
    teams: { developers: ['host', 'p2'], qa: ['co', 'gone'], spectators: [] },
    tickets: [{ id: 't1', title: 'T1', description: '' }],
    currentTicket: { id: 't1', title: 'T1', description: '' },
    completedTickets: [],
    gamePhase: phase,
    playerCombatStates: {},
    playerPositions: {},
  } as unknown as Lobby;
}

function setup(actor: Actor, phase = 'lobby') {
  const lobby = makeLobby(phase);
  if (actor === 'removed') lobby.coHostIds = ['co']; // 'gone' was never / no longer a co-host
  const gs = new GameStateManager();
  gs.syncPlayerToLobby('host', lobby);
  return { gs, lobby, id: ACTORS[actor] };
}

const allowed = (a: Actor) => a === 'host' || a === 'cohost';

describe('co-host permissions: gameState', () => {
  const cases: Array<[string, string, (gs: GameStateManager, id: string) => unknown]> = [
    ['assignTeam', 'lobby', (gs, id) => gs.assignTeam(id, 'p2', 'qa')],
    ['addTicketsToLobby', 'lobby', (gs, id) => gs.addTicketsToLobby(id, [{ id: 'x', title: 'X', description: '' }])],
    ['removeTicketFromLobby', 'lobby', (gs, id) => gs.removeTicketFromLobby(id, 't1')],
    ['addTickets', 'lobby', (gs, id) => gs.addTickets(id, [{ id: 'x', title: 'X', description: '' }])],
    ['removeTicket', 'lobby', (gs, id) => gs.removeTicket(id, 't1')],
    ['startBattle', 'lobby', (gs, id) => gs.startBattle(id, [{ id: 'x', title: 'X', description: '' }])],
    ['abandonQuest', 'battle', (gs, id) => gs.abandonQuest(id)],
    ['returnToLobby', 'victory', (gs, id) => gs.returnToLobby(id)],
  ];
  for (const [name, phase, call] of cases) {
    for (const actor of ['host', 'cohost', 'player', 'removed'] as Actor[]) {
      it(`${name} as ${actor} is ${allowed(actor) ? 'allowed' : 'refused'}`, () => {
        const { gs, id } = setup(actor, phase);
        const r = call(gs, id);
        if (allowed(actor)) expect(r).not.toBeNull();
        else expect(r).toBeNull();
      });
    }
  }
});

describe('co-host permissions: EstimationManager', () => {
  function mgr(lobby: Lobby) {
    const deps = {
      eventBus: new ScopedEventBus(),
      getLobby: () => lobby,
      getPlayerLobby: (id: string) => (lobby.players.some(p => p.id === id) ? lobby : null),
      emitToLobby: vi.fn(),
      combat: { stopAttackLoops: vi.fn() },
      isPlayerDisconnected: vi.fn(() => false),
      getEstimationRules: () => BATTLE_ESTIMATION_RULES,
      battle: { onRoundBegin: vi.fn(), onTicketClosed: vi.fn() },
    } as unknown as EstimationManagerDeps;
    return new EstimationManager(deps);
  }
  for (const actor of ['host', 'cohost', 'player', 'removed'] as Actor[]) {
    it(`forceReveal as ${actor}`, () => {
      const { lobby, id } = setup(actor, 'battle');
      const r = mgr(lobby).forceReveal(id);
      if (allowed(actor)) expect((r as { reason?: string }).reason).not.toBe('not_host');
      else expect(r).toEqual({ ok: false, reason: 'not_host' });
    });
    it(`hostFinalize as ${actor}`, () => {
      const { lobby, id } = setup(actor, 'discussion');
      const r = mgr(lobby).hostFinalize('L1', id, {});
      if (allowed(actor)) expect((r as { reason?: string }).reason).not.toBe('not_host');
      else expect(r).toEqual({ ok: false, reason: 'not_host' });
    });
  }
});

describe('co-host permissions: handlers', () => {
  function deps(lobby: Lobby) {
    const startBattle = vi.fn(() => ({ error: 'stop here' }));
    const d = {
      gameState: { startBattle },
      estimationManager: { beginRound: vi.fn(() => true), handlePhaseChanged: vi.fn() },
      sessionManager: { getPlayerLobby: vi.fn(() => lobby), getLobby: vi.fn(() => lobby), recordPlayerActivity: vi.fn() },
      eventBus: { emit: vi.fn() },
      emitFineGrained: vi.fn(),
      io: { to: vi.fn(() => ({ emit: vi.fn() })) },
    } as unknown as EstimationHandlerDeps;
    return { d, startBattle };
  }
  for (const actor of ['host', 'cohost', 'player', 'removed'] as Actor[]) {
    it(`start_battle as ${actor}`, () => {
      const lobby = makeLobby('lobby');
      const { d, startBattle } = deps(lobby);
      const m = makeMockSocket();
      m.socket.data.playerId = ACTORS[actor];
      handleStartBattle(m.socket as never, d);
      if (allowed(actor)) expect(startBattle).toHaveBeenCalled();
      else {
        expect(startBattle).not.toHaveBeenCalled();
        expect(m.emitted).toContainEqual({ event: 'game_error', data: { message: 'Only the host can start the battle' } });
      }
    });
    it(`proceed_next_level as ${actor}`, () => {
      const lobby = makeLobby('battle'); // wrong phase: allowed actors reach the phase check, not the permission refusal
      const { d } = deps(lobby);
      const m = makeMockSocket();
      m.socket.data.playerId = ACTORS[actor];
      m.socket.data.lobbyId = 'L1';
      handleProceedNextLevel(m.socket as never, d);
      const msgs = m.emitted.map(e => (e.data as { message?: string }).message);
      if (allowed(actor)) expect(msgs).not.toContain('Only host can proceed to next level');
      else expect(msgs).toContain('Only host can proceed to next level');
    });
  }
});
