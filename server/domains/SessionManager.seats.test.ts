/**
 * Seat assignment tests (Phase 57-04, D-02 / D-05 / D-07 / D-35).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SessionManager } from './SessionManager';
import { ScopedEventBus } from '../events';
import type { TeamType } from '@shared/gameEvents';

describe('SessionManager seats', () => {
  let sm: SessionManager;
  let bus: ScopedEventBus;

  beforeEach(() => {
    bus = new ScopedEventBus();
    sm = new SessionManager({ eventBus: bus });
  });

  const seatOf = (lobbyId: string, id: string) =>
    sm.getLobby(lobbyId)!.players.find((p) => p.id === id)!.seatIndex;

  it('host starts as a spectator with no seat, then takes developer seat 0', () => {
    const lobby = sm.createLobby('Host', 'L');
    expect(lobby.players[0].team).toBe('spectators');
    expect(lobby.players[0].seatIndex).toBeUndefined();
    sm.changeOwnTeam(lobby.hostId, 'developers');
    expect(seatOf(lobby.id, lobby.hostId)).toBe(0);
  });

  it('assigns lowest free seats per team', () => {
    const lobby = sm.createLobby('Host', 'L');
    sm.changeOwnTeam(lobby.hostId, 'developers');
    const a = sm.joinLobby(lobby.id, 'A').player;
    const b = sm.joinLobby(lobby.id, 'B').player;
    const c = sm.joinLobby(lobby.id, 'C').player;
    expect([a, b, c].map((p) => p.seatIndex)).toEqual([1, 2, 3]);
    const q = sm.joinLobby(lobby.id, 'Q').player;
    sm.changeOwnTeam(q.id, 'qa');
    expect(seatOf(lobby.id, q.id)).toBe(0);
  });

  it('keeps seats stable when someone leaves and reuses the freed seat', () => {
    const lobby = sm.createLobby('Host', 'L');
    sm.changeOwnTeam(lobby.hostId, 'developers');
    const a = sm.joinLobby(lobby.id, 'A').player;
    const b = sm.joinLobby(lobby.id, 'B').player;
    const c = sm.joinLobby(lobby.id, 'C').player;
    sm.removePlayer(a.id);
    expect(seatOf(lobby.id, lobby.hostId)).toBe(0);
    expect(seatOf(lobby.id, b.id)).toBe(2);
    expect(seatOf(lobby.id, c.id)).toBe(3);
    const d = sm.joinLobby(lobby.id, 'D').player;
    expect(d.seatIndex).toBe(1);
  });

  it('moves a player to the first free seat on the new team and frees the old one', () => {
    const lobby = sm.createLobby('Host', 'L');
    sm.changeOwnTeam(lobby.hostId, 'developers');
    const a = sm.joinLobby(lobby.id, 'A').player;
    const b = sm.joinLobby(lobby.id, 'B').player;
    sm.changeOwnTeam(a.id, 'qa');
    expect(seatOf(lobby.id, a.id)).toBe(0);
    expect(seatOf(lobby.id, lobby.hostId)).toBe(0);
    expect(seatOf(lobby.id, b.id)).toBe(2);
    expect(sm.joinLobby(lobby.id, 'E').player.seatIndex).toBe(1);
  });

  it('clears the seat for spectators and re-seats on return', () => {
    const lobby = sm.createLobby('Host', 'L');
    sm.changeOwnTeam(lobby.hostId, 'developers');
    const a = sm.joinLobby(lobby.id, 'A').player;
    sm.changeOwnTeam(a.id, 'spectators');
    expect(seatOf(lobby.id, a.id)).toBeUndefined();
    sm.changeOwnTeam(a.id, 'developers');
    expect(seatOf(lobby.id, a.id)).toBe(1);
  });

  it('assignTeam by the host uses the same rule', () => {
    const lobby = sm.createLobby('Host', 'L');
    const a = sm.joinLobby(lobby.id, 'A').player;
    sm.assignTeam(lobby.hostId, a.id, 'qa');
    expect(seatOf(lobby.id, a.id)).toBe(0);
    sm.assignTeam(lobby.hostId, a.id, 'spectators');
    expect(seatOf(lobby.id, a.id)).toBeUndefined();
  });

  it('keeps the seat across a token reconnect', () => {
    const lobby = sm.createLobby('Host', 'L');
    sm.changeOwnTeam(lobby.hostId, 'developers');
    const a = sm.joinLobby(lobby.id, 'A').player;
    const disc = sm.handlePlayerDisconnect(a.id)!;
    const rec = sm.attemptPlayerReconnect(disc.reconnectToken);
    expect(rec.result).toBe('success');
    expect(seatOf(lobby.id, a.id)).toBe(1);
  });

  it('gives a stale same-name rejoin its old seat when free, else lowest free', () => {
    const lobby = sm.createLobby('Host', 'L');
    sm.changeOwnTeam(lobby.hostId, 'developers');
    sm.joinLobby(lobby.id, 'A');
    const b = sm.joinLobby(lobby.id, 'B').player;
    sm.joinLobby(lobby.id, 'C');
    expect(b.seatIndex).toBe(2);
    sm.handlePlayerDisconnect(b.id);
    const expire = () => {
      const entry = (sm as any).disconnectedPlayers.get(b.id);
      if (entry) entry.graceExpiresAt = Date.now() - 1;
    };
    expire();
    const back = sm.joinLobby(lobby.id, 'B').player;
    expect(back.id).not.toBe(b.id);
    expect(back.seatIndex).toBe(2);

    // Seat taken meanwhile: lowest free seat instead.
    sm.handlePlayerDisconnect(back.id);
    (sm as any).disconnectedPlayers.get(back.id).graceExpiresAt = Date.now() - 1;
    const stale = lobby.players.find((p) => p.id === back.id)!;
    const staleSeat = stale.seatIndex;
    stale.seatIndex = 7; // pretend it held seat 7, then someone else holds nothing at 7
    const again = sm.joinLobby(lobby.id, 'B').player;
    expect(again.seatIndex).toBe(7);
    expect(staleSeat).toBe(2);
  });

  it('announces seatIndex on session:player_joined and session:team_changed', () => {
    const spy = vi.spyOn(bus, 'emit');
    const lobby = sm.createLobby('Host', 'L');
    const create = spy.mock.calls.find((c) => c[0] === 'session:player_joined')!;
    expect((create[1] as any).seatIndex).toBeUndefined();
    const a = sm.joinLobby(lobby.id, 'A').player;
    const joins = spy.mock.calls.filter((c) => c[0] === 'session:player_joined');
    expect((joins[1][1] as any).seatIndex).toBe(a.seatIndex);
    sm.changeOwnTeam(a.id, 'qa');
    sm.changeOwnTeam(a.id, 'spectators');
    const changes = spy.mock.calls.filter((c) => c[0] === 'session:team_changed');
    expect((changes[0][1] as any).seatIndex).toBe(0);
    expect((changes[1][1] as any).seatIndex).toBeUndefined();
  });

  it('lobby.teams entries carry the same seatIndex as lobby.players', () => {
    const lobby = sm.createLobby('Host', 'L');
    sm.changeOwnTeam(lobby.hostId, 'developers');
    sm.joinLobby(lobby.id, 'A');
    const l = sm.getLobby(lobby.id)!;
    for (const p of l.teams.developers) {
      expect(p.seatIndex).toBe(l.players.find((x) => x.id === p.id)!.seatIndex);
    }
  });

  it('property: seeded random roster ops never duplicate a seat or move bystanders', () => {
    let s = 12345;
    const rnd = (n: number) => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s % n;
    };
    const lobby = sm.createLobby('Host', 'L');
    const teams: TeamType[] = ['developers', 'qa', 'spectators'];
    let n = 0;
    for (let i = 0; i < 200; i++) {
      const l = sm.getLobby(lobby.id)!;
      const before = new Map(l.players.map((p) => [p.id, [p.team, p.seatIndex] as const]));
      const op = rnd(4);
      let changed: string | undefined;
      const candidates = l.players.filter((p) => p.id !== l.hostId);
      if (op === 0 || candidates.length === 0) {
        sm.joinLobby(lobby.id, `P${n++}`);
      } else if (op === 1) {
        sm.removePlayer(candidates[rnd(candidates.length)].id);
      } else {
        const t = candidates[rnd(candidates.length)];
        const team = op === 2 ? teams[rnd(3)] : 'spectators';
        if (t.team !== team) changed = t.id;
        sm.changeOwnTeam(t.id, team);
      }
      const after = sm.getLobby(lobby.id)!;
      for (const team of teams) {
        const seats = after.players
          .filter((p) => p.team === team && team !== 'spectators')
          .map((p) => p.seatIndex);
        expect(seats.every((x) => x !== undefined)).toBe(true);
        expect(new Set(seats).size).toBe(seats.length);
      }
      for (const p of after.players) {
        if (p.team === 'spectators') expect(p.seatIndex).toBeUndefined();
        const prev = before.get(p.id);
        if (prev && p.id !== changed) expect(p.seatIndex).toBe(prev[1]);
      }
    }
  });
});
