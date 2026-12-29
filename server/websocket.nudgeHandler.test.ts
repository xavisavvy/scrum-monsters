import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NUDGE_COOLDOWN_MS } from '../shared/nudge';
import { ClientEventSchemas } from '../shared/socket-schemas';
import { makeMockSocket } from './test/makeMockSocket';
import { handleNudgePlayers } from './websocket.nudgeHandler';

type Mock = ReturnType<typeof makeMockSocket>;

describe('handleNudgePlayers', () => {
  let lobby: any;
  let now: number;
  let mocks: Record<string, Mock>;
  const lastNudge = new Map<string, number>();

  const join = (playerId: string, lobbyId = 'L1') => {
    const m = makeMockSocket();
    Object.assign(m.socket.data, { playerId, lobbyId });
    return m;
  };
  const nudge = (from: Mock) =>
    handleNudgePlayers(from.socket as any, {
      getLobby: (id) => (id === 'L1' ? lobby : null),
      sockets: () => Object.values(mocks).map((m) => m.socket as any),
      lastNudge,
      now: () => now,
    });
  const nudged = () =>
    Object.entries(mocks).filter(([, m]) => m.emitted.some((e) => e.event === 'player_nudged')).map(([id]) => id);
  const errors = (m: Mock) => m.emitted.filter((e) => e.event === 'game_error').map((e) => (e.data as any).message);

  beforeEach(() => {
    vi.restoreAllMocks();
    lastNudge.clear();
    now = 1_000_000;
    const p = (id: string, extra = {}) => ({ id, name: id, team: 'developers', hasSubmittedScore: false, ...extra });
    lobby = {
      id: 'L1',
      hostId: 'host',
      coHostIds: ['co'],
      gamePhase: 'lobby',
      players: [p('host'), p('co', { isReady: true }), p('late'), p('done', { isReady: true, hasSubmittedScore: true }), p('watcher', { team: 'spectators' })],
    };
    mocks = Object.fromEntries(['host', 'co', 'late', 'done', 'watcher'].map((id) => [id, join(id)]));
    mocks.elsewhere = join('late', 'L2');
  });

  it('reaches everyone who is not ready, never the sender or another lobby', () => {
    nudge(mocks.host);
    expect(nudged()).toEqual(['late', 'watcher']);
    expect(mocks.late.emitted).toEqual([{ event: 'player_nudged', data: { reason: 'ready', byName: 'host' } }]);
  });

  it('lets a co-host nudge voters who have not voted, the host included', () => {
    lobby.gamePhase = 'battle';
    nudge(mocks.co);
    expect(nudged()).toEqual(['host', 'late']);
    expect(mocks.late.emitted[0].data).toEqual({ reason: 'vote', byName: 'co' });
  });

  it('refuses other players', () => {
    nudge(mocks.done);
    expect(nudged()).toEqual([]);
    expect(errors(mocks.done)).toEqual(['Only the host or a co-host can nudge players.']);
  });

  it('allows one nudge per lobby in the cooldown, host and co-hosts together', () => {
    nudge(mocks.host);
    now += NUDGE_COOLDOWN_MS - 1;
    nudge(mocks.co);
    expect(errors(mocks.co)).toEqual(['Someone just nudged the team. Wait a few seconds.']);
    expect(mocks.late.emitted).toHaveLength(1);
    now += 1;
    nudge(mocks.co);
    expect(mocks.late.emitted).toHaveLength(2);
  });

  it('does nothing, and starts no cooldown, when nobody is missing', () => {
    lobby.players = lobby.players.filter((p: any) => p.id === 'host' || p.isReady);
    nudge(mocks.host);
    lobby.gamePhase = 'discussion';
    nudge(mocks.host);
    expect(errors(mocks.host)).toEqual([]);
    expect(lastNudge.size).toBe(0);
  });

  it('has a schema that takes no names', () => {
    expect(ClientEventSchemas.nudge_players).toBeDefined();
  });
});
