/**
 * Removing an offline player, coming back, and what an old token answers
 * (Phase 64: D-01 to D-05).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SessionManager } from './SessionManager';
import { ScopedEventBus } from '../events';
import { PlayerNotFoundError, PlayerNotHostError } from '../errors/SessionErrors';
import type { GamePhase, Lobby, Player } from '../../shared/gameEvents';

describe('SessionManager - removing an offline player', () => {
  let sm: SessionManager;
  let bus: ScopedEventBus;
  let left: Array<{ lobbyId: string; playerId: string; removedName?: string }>;
  let accounts: Map<string, number>;

  beforeEach(() => {
    bus = new ScopedEventBus();
    accounts = new Map();
    sm = new SessionManager({ eventBus: bus, getUserId: (id) => accounts.get(id) });
    left = [];
    bus.on('session:player_left', (payload) => {
      left.push(payload);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Host, a co-host pair, an ordinary player and a spectator. */
  function setup() {
    const lobby = sm.createLobby('Host', 'L');
    const hostId = lobby.hostId;
    const join = (name: string) => sm.joinLobby(lobby.id, name).player;
    const co = join('Cody');
    const co2 = join('Cleo');
    const sam = join('Sam');
    const spec = join('Spec');
    sm.changeOwnTeam(spec.id, 'spectators');
    sm.addCoHost(lobby.id, hostId, co.id);
    sm.addCoHost(lobby.id, hostId, co2.id);
    return { lobby, hostId, co, co2, sam, spec };
  }

  const offline = (id: string) => sm.handlePlayerDisconnect(id)!.reconnectToken;
  const remove = (lobby: Lobby, id: string) => sm.removeOfflinePlayer(lobby.id, lobby.hostId, id);
  /** Takes the player offline, removes them, and returns their last token. */
  function removeAway(lobby: Lobby, player: Player): string {
    const token = offline(player.id);
    remove(lobby, player.id);
    return token;
  }

  describe('a token that arrives after the grace period and before the sweep', () => {
    /** Takes the player offline and lets the grace period run out, unswept. */
    function lapsed(id: string) {
      vi.useFakeTimers();
      const token = offline(id);
      vi.advanceTimersByTime(10 * 60 * 1000 + 1);
      expect(sm.attemptPlayerReconnect(token).result).toBe('grace_expired');
    }
    const names = (lobby: Lobby) => lobby.players.map((p) => p.name);

    it('leaves a player for the sweep, which removes them once', () => {
      const { lobby, sam } = setup();
      lapsed(sam.id);

      sm.processDisconnectedPlayers();
      sm.processDisconnectedPlayers();

      expect(names(lobby)).not.toContain('Sam');
      expect(lobby.offlinePlayerIds).toEqual([]);
      expect(left.map((e) => e.playerId)).toEqual([sam.id]);
    });

    it('leaves a player the host can still remove', () => {
      const { lobby, sam } = setup();
      lapsed(sam.id);

      expect(remove(lobby, sam.id)).toBe('removed');
      sm.processDisconnectedPlayers();

      expect(left.map((e) => e.playerId)).toEqual([sam.id]);
    });

    it('lets the player join again by name, without a second Sam', () => {
      const { lobby, sam } = setup();
      lapsed(sam.id);

      expect(sm.joinLobby(lobby.id, 'Sam').player.name).toBe('Sam');
      sm.processDisconnectedPlayers();

      expect(names(lobby).filter((n) => n.startsWith('Sam'))).toEqual(['Sam']);
      expect(left.map((e) => e.playerId)).toEqual([sam.id]);
    });

    it('still passes the host role on when the sweep removes the host', () => {
      const { lobby, hostId, co } = setup();
      lapsed(hostId);

      const transfers = sm.processDisconnectedPlayers();

      expect(transfers).toEqual([expect.objectContaining({ oldHostId: hostId, newHostId: co.id })]);
      expect(lobby.hostId).toBe(co.id);
      expect(names(lobby)).not.toContain('Host');
      expect(left.map((e) => e.playerId)).toEqual([hostId]);
    });

    // D-19: a join by name never removes the host's record, so until the sweep
    // the name is taken. The sweep then removes the old record; nothing stays.
    it('leaves no ghost when the host joins again by name before the sweep', () => {
      const { lobby, hostId, co } = setup();
      lapsed(hostId);

      const back = sm.joinLobby(lobby.id, 'Host').player;
      sm.processDisconnectedPlayers();

      expect(back.name).toBe('Host (2)');
      expect(lobby.hostId).toBe(co.id);
      expect(lobby.players.map((p) => p.id)).not.toContain(hostId);
      expect(lobby.offlinePlayerIds).toEqual([]);
    });
  });

  describe('refusals change nothing', () => {
    function snapshot(lobby: Lobby, tokens: string[]) {
      return JSON.stringify({
        players: lobby.players,
        offline: lobby.offlinePlayerIds,
        coHosts: lobby.coHostIds,
        tokens: tokens.map((t) => sm.validateReconnectToken(t)),
      });
    }

    function expectRefused(
      lobby: Lobby,
      actorId: string,
      targetId: string,
      expected: { code: string } | typeof PlayerNotHostError,
    ) {
      const tokens = lobby.players.map(
        (p) => sm.generateReconnectToken(p.id, lobby.id, p.name),
      );
      const before = snapshot(lobby, tokens);
      left.length = 0;
      const act = () => sm.removeOfflinePlayer(lobby.id, actorId, targetId);
      if (typeof expected === 'function') expect(act).toThrow(expected);
      else expect(act).toThrowError(expect.objectContaining(expected));
      expect(snapshot(lobby, tokens)).toBe(before);
      expect(left).toEqual([]);
    }

    it('an online target', () => {
      const { lobby, hostId, sam } = setup();
      expectRefused(lobby, hostId, sam.id, { code: 'TARGET_ONLINE' });
    });

    it('an ordinary player and a spectator as actor', () => {
      const { lobby, co, sam, spec } = setup();
      offline(co.id);
      expectRefused(lobby, sam.id, co.id, PlayerNotHostError);
      expectRefused(lobby, spec.id, co.id, PlayerNotHostError);
    });

    it('a co-host against the host, another co-host and themselves', () => {
      const { lobby, hostId, co, co2 } = setup();
      offline(hostId);
      offline(co2.id);
      expectRefused(lobby, co.id, hostId, { code: 'TARGET_IS_HOST' });
      expectRefused(lobby, co.id, co2.id, { code: 'TARGET_IS_CO_HOST' });
      expectRefused(lobby, co.id, co.id, { code: 'CANNOT_REMOVE_SELF' });
    });

    it('the host against themselves', () => {
      const { lobby, hostId } = setup();
      expectRefused(lobby, hostId, hostId, { code: 'TARGET_IS_HOST' });
    });

    it.each(['battle', 'reveal', 'scoring', 'next_level'] as GamePhase[])(
      'the Battle phase %s',
      (phase) => {
        const { lobby, hostId, sam } = setup();
        offline(sam.id);
        lobby.gamePhase = phase;
        expectRefused(lobby, hostId, sam.id, { code: 'WRONG_PHASE' });
      },
    );

    it('an actor who is not in the lobby', () => {
      const { lobby, sam } = setup();
      offline(sam.id);
      expect(() => sm.removeOfflinePlayer(lobby.id, 'nobody', sam.id)).toThrow(PlayerNotFoundError);
      expect(lobby.players).toContain(sam);
    });
  });

  it("answers 'gone' for a target outside the actor's lobby", () => {
    const { lobby, hostId } = setup();
    const other = sm.createLobby('Other', 'O');
    const stranger = sm.joinLobby(other.id, 'Zed').player;
    offline(stranger.id);
    left.length = 0;

    expect(sm.removeOfflinePlayer(lobby.id, hostId, stranger.id)).toBe('gone');
    expect(sm.removeOfflinePlayer(lobby.id, hostId, 'nobody')).toBe('gone');
    expect(other.players).toContain(stranger);
    expect(other.offlinePlayerIds).toEqual([stranger.id]);
    expect(left).toEqual([]);
  });

  describe('who can be removed', () => {
    it('lets a co-host remove a player and a spectator, and the host a co-host', () => {
      const { lobby, hostId, co, co2, sam, spec } = setup();
      offline(sam.id);
      offline(spec.id);
      offline(co2.id);
      expect(sm.removeOfflinePlayer(lobby.id, co.id, sam.id)).toBe('removed');
      expect(sm.removeOfflinePlayer(lobby.id, co.id, spec.id)).toBe('removed');
      expect(sm.removeOfflinePlayer(lobby.id, hostId, co2.id)).toBe('removed');
      expect(lobby.players.map((p) => p.name)).toEqual(['Host', 'Cody']);
    });

    it('works at once and synchronously', () => {
      const { lobby, sam } = setup();
      offline(sam.id);
      const result = remove(lobby, sam.id);
      expect(typeof result).toBe('string');
      expect(lobby.players).not.toContain(sam);
    });

    it('works on a player whose grace period ran out but who is not swept yet', () => {
      vi.useFakeTimers();
      const { lobby, sam } = setup();
      offline(sam.id);
      vi.advanceTimersByTime(11 * 60 * 1000);
      expect(sm.isPlayerDisconnected(sam.id)).toBe(false);
      expect(remove(lobby, sam.id)).toBe('removed');
    });

    it('works during a Simple round', () => {
      const { lobby, sam } = setup();
      offline(sam.id);
      lobby.gameMode = 'simple';
      lobby.gamePhase = 'battle';
      expect(remove(lobby, sam.id)).toBe('removed');
    });
  });

  it('leaves nothing of a removed player behind', () => {
    vi.useFakeTimers();
    const { lobby, hostId, co2 } = setup();
    offline(co2.id);
    left.length = 0;

    remove(lobby, co2.id);

    expect(lobby.players.some((p) => p.id === co2.id)).toBe(false);
    for (const team of Object.values(lobby.teams)) {
      expect(team.some((p) => p.id === co2.id)).toBe(false);
    }
    expect(lobby.offlinePlayerIds).not.toContain(co2.id);
    expect(lobby.coHostIds).not.toContain(co2.id);
    expect(lobby.playerCombatStates[co2.id]).toBeUndefined();
    expect(lobby.playerPositions[co2.id]).toBeUndefined();
    expect(sm.isPlayerDisconnected(co2.id)).toBe(false);
    expect(sm.getPlayerLobby(co2.id)).toBeNull();
    expect(left).toEqual([{ lobbyId: lobby.id, playerId: co2.id, removedName: 'Cleo' }]);

    left.length = 0;
    vi.advanceTimersByTime(11 * 60 * 1000);
    expect(sm.processDisconnectedPlayers()).toEqual([]);
    expect(left).toEqual([]);
    expect(lobby.hostId).toBe(hostId);
  });

  describe('other ways out send no name and record nothing', () => {
    function expectForgotten(lobby: Lobby, token: string) {
      expect(left.length).toBeGreaterThan(0);
      expect(left.every((e) => e.removedName === undefined)).toBe(true);
      expect(sm.attemptPlayerReconnect(token).result).not.toBe('removed');
      if (sm.getLobby(lobby.id)) {
        expect(sm.joinLobby(lobby.id, 'Sam').player.hasSelectedAvatar).toBe(false);
      }
    }

    function chosenOffline() {
      const s = setup();
      s.sam.avatar = s.sam.avatarClass = 'wizard';
      s.sam.hasSelectedAvatar = true;
      const token = offline(s.sam.id);
      left.length = 0;
      return { ...s, token };
    }

    it('leave', () => {
      const { lobby, sam, token } = chosenOffline();
      sm.removePlayer(sam.id);
      expectForgotten(lobby, token);
    });

    it('grace expiry', () => {
      vi.useFakeTimers();
      const { lobby, token } = chosenOffline();
      vi.advanceTimersByTime(11 * 60 * 1000);
      sm.processDisconnectedPlayers();
      expectForgotten(lobby, token);
    });

    it('the idle reaper', () => {
      const { lobby, token } = chosenOffline();
      sm.reapIdleLobbies(Date.now() + 31 * 60 * 1000);
      expectForgotten(lobby, token);
    });

    it('the abandoned recurring room', () => {
      vi.useFakeTimers();
      const room = sm.createLobby('Host', 'L', { customLobbyId: 'ROOM1' });
      const sam = sm.joinLobby(room.id, 'Sam').player;
      offline(room.hostId);
      const token = offline(sam.id);
      left.length = 0;
      vi.advanceTimersByTime(3 * 60 * 1000);
      const fresh = sm.createLobby('Next', 'L', { customLobbyId: 'ROOM1' });
      expectForgotten(fresh, token);
    });
  });

  describe("the old token answers 'removed'", () => {
    it('for the last token, an older one, and after the player came back', () => {
      const { lobby, sam } = setup();
      const older = sm.generateReconnectToken(sam.id, lobby.id, sam.name);
      const last = sm.generateReconnectToken(sam.id, lobby.id, sam.name);
      offline(sam.id);
      remove(lobby, sam.id);

      expect(sm.attemptPlayerReconnect(last).result).toBe('removed');
      expect(sm.attemptPlayerReconnect(older).result).toBe('removed');
      sm.joinLobby(lobby.id, 'Sam');
      expect(sm.attemptPlayerReconnect(last).result).toBe('removed');
    });

    it("but 'invalid_token' for a changed signature", () => {
      const { lobby, sam } = setup();
      const token = removeAway(lobby, sam);
      const data = JSON.parse(Buffer.from(token, 'base64').toString());
      data.signature = data.signature.replace(/^./, (c: string) => (c === '0' ? '1' : '0'));
      const forged = Buffer.from(JSON.stringify(data)).toString('base64');
      expect(sm.attemptPlayerReconnect(forged).result).toBe('invalid_token');
    });

    it("and 'lobby_closed' once the lobby is gone", () => {
      const { lobby, sam } = setup();
      const token = removeAway(lobby, sam);
      for (const id of lobby.players.map((p) => p.id)) sm.removePlayer(id);
      expect(sm.attemptPlayerReconnect(token).result).toBe('lobby_closed');
    });
  });

  describe('coming back (D-05)', () => {
    function chooseHero(player: Player, hero: 'wizard' | 'ranger' | 'warrior' | 'rogue') {
      player.avatar = player.avatarClass = hero;
      player.hasSelectedAvatar = true;
    }

    it.each(['wizard', 'warrior'] as const)(
      'restores hero, team and a free seat for a %s, without role or vote',
      (hero) => {
        const { lobby, co2 } = setup();
        sm.changeOwnTeam(co2.id, 'qa');
        chooseHero(co2, hero);
        co2.currentScore = 5;
        co2.hasSubmittedScore = true;
        lobby.playerCombatStates[co2.id].hp = 10;
        const seat = co2.seatIndex;
        removeAway(lobby, co2);

        const back = sm.joinLobby(lobby.id, 'Cleo').player;

        expect(back).toMatchObject({
          name: 'Cleo', avatar: hero, avatarClass: hero, team: 'qa',
          seatIndex: seat, hasSelectedAvatar: true, isHost: false, hasSubmittedScore: false,
        });
        expect(back.id).not.toBe(co2.id);
        expect(back.currentScore).toBeUndefined();
        expect(lobby.coHostIds).not.toContain(back.id);
        expect(lobby.playerCombatStates[back.id].hp).toBe(100);
      },
    );

    it('keeps the selection open for a player who had not chosen', () => {
      const { lobby, sam } = setup();
      removeAway(lobby, sam);
      expect(sm.joinLobby(lobby.id, 'Sam').player.hasSelectedAvatar).toBe(false);
    });

    it('takes another seat when the old one is taken', () => {
      const { lobby, sam } = setup();
      const seat = sam.seatIndex;
      removeAway(lobby, sam);
      const newcomer = sm.joinLobby(lobby.id, 'Nia').player;
      expect(newcomer.seatIndex).toBe(seat);
      expect(sm.joinLobby(lobby.id, 'Sam').player.seatIndex).not.toBe(seat);
    });

    it('restores once', () => {
      const { lobby, sam } = setup();
      chooseHero(sam, 'wizard');
      removeAway(lobby, sam);
      sm.joinLobby(lobby.id, 'Sam');
      expect(sm.joinLobby(lobby.id, 'Sam').player).toMatchObject({
        name: 'Sam (2)', avatar: 'warrior', hasSelectedAvatar: false,
      });
    });

    it('does not claim a record on a duplicate join from a present player', () => {
      const { lobby, sam, co } = setup();
      chooseHero(sam, 'wizard');
      removeAway(lobby, sam);
      sm.joinLobby(lobby.id, 'Sam', co.id);
      expect(sm.joinLobby(lobby.id, 'Sam').player.avatar).toBe('wizard');
    });

    it.each([
      ['Sam (2)', 'Sam'],
      ['Sam', 'Sam (2)'],
    ])('gives two removed Sams their own hero and team back (%s first)', (first, second) => {
      const { lobby, sam } = setup();
      const sam2 = sm.joinLobby(lobby.id, 'Sam').player;
      expect(sam2.name).toBe('Sam (2)');
      chooseHero(sam, 'wizard');
      chooseHero(sam2, 'ranger');
      sm.changeOwnTeam(sam2.id, 'qa');
      removeAway(lobby, sam);
      removeAway(lobby, sam2);
      const expected: Record<string, object> = {
        Sam: { avatar: 'wizard', team: 'developers' },
        'Sam (2)': { avatar: 'ranger', team: 'qa' },
      };

      expect(sm.joinLobby(lobby.id, first).player).toMatchObject(expected[first]);
      expect(sm.joinLobby(lobby.id, second).player).toMatchObject(expected[second]);
    });

    it('gives a removed "Sam (2)" their hero when "Sam" is still in the game', () => {
      const { lobby } = setup();
      const sam2 = sm.joinLobby(lobby.id, 'Sam').player;
      chooseHero(sam2, 'ranger');
      sm.changeOwnTeam(sam2.id, 'qa');
      removeAway(lobby, sam2);

      expect(sm.joinLobby(lobby.id, 'Sam').player).toMatchObject({
        name: 'Sam (2)', avatar: 'ranger', team: 'qa',
      });
    });

    describe('accounts', () => {
      it('keeps a record from another account for its owner', () => {
        const { lobby, sam } = setup();
        accounts.set(sam.id, 1);
        chooseHero(sam, 'wizard');
        removeAway(lobby, sam);

        expect(sm.joinLobby(lobby.id, 'Sam', undefined, 2).player.avatar).toBe('warrior');
        expect(sm.joinLobby(lobby.id, 'Sam', undefined, 1).player.avatar).toBe('wizard');
      });

      it('prefers the own account over the exact name', () => {
        const { lobby, sam } = setup();
        const sam2 = sm.joinLobby(lobby.id, 'Sam').player;
        accounts.set(sam2.id, 2);
        chooseHero(sam, 'wizard');
        chooseHero(sam2, 'ranger');
        removeAway(lobby, sam2);
        removeAway(lobby, sam);

        expect(sm.joinLobby(lobby.id, 'Sam', undefined, 2).player.avatar).toBe('ranger');
      });

      it.each([
        ['a record without an account', undefined, 7],
        ['a joiner without an account', 7, undefined],
      ])('matches %s by name alone', (_label, recorded, joining) => {
        const { lobby, sam } = setup();
        if (recorded !== undefined) accounts.set(sam.id, recorded);
        chooseHero(sam, 'wizard');
        removeAway(lobby, sam);
        expect(sm.joinLobby(lobby.id, 'Sam', undefined, joining).player.avatar).toBe('wizard');
      });
    });

    it('takes the newest of two records with the same name', () => {
      const { lobby, sam } = setup();
      chooseHero(sam, 'wizard');
      removeAway(lobby, sam);
      const again = sm.joinLobby(lobby.id, 'Sam').player;
      chooseHero(again, 'rogue');
      removeAway(lobby, again);
      expect(sm.joinLobby(lobby.id, 'Sam').player.avatar).toBe('rogue');
    });

    it('remembers nothing in a recreated lobby with the same id', () => {
      const room = sm.createLobby('Host', 'L', { customLobbyId: 'ROOM2' });
      const sam = sm.joinLobby(room.id, 'Sam').player;
      chooseHero(sam, 'wizard');
      const token = removeAway(room, sam);
      sm.removePlayer(room.hostId);

      const fresh = sm.createLobby('Host', 'L', { customLobbyId: 'ROOM2' });

      expect(sm.attemptPlayerReconnect(token).result).toBe('invalid_token');
      expect(sm.joinLobby(fresh.id, 'Sam').player.avatar).toBe('warrior');
    });

    it('forgets the lobby when the idle reaper takes it', () => {
      const room = sm.createLobby('Host', 'L', { customLobbyId: 'ROOM3' });
      const sam = sm.joinLobby(room.id, 'Sam').player;
      const token = removeAway(room, sam);
      sm.reapIdleLobbies(Date.now() + 31 * 60 * 1000);
      sm.createLobby('Host', 'L', { customLobbyId: 'ROOM3' });
      expect(sm.attemptPlayerReconnect(token).result).toBe('invalid_token');
    });

    it('keeps 50 records per lobby and drops the oldest', () => {
      const lobby = sm.createLobby('Host', 'L');
      const tokens: string[] = [];
      for (let i = 1; i <= 51; i++) {
        tokens.push(removeAway(lobby, sm.joinLobby(lobby.id, `P${i}`).player));
      }
      expect(sm.attemptPlayerReconnect(tokens[0]).result).toBe('invalid_token');
      expect(sm.attemptPlayerReconnect(tokens[1]).result).toBe('removed');
      expect(sm.attemptPlayerReconnect(tokens[50]).result).toBe('removed');
    });
  });
});
