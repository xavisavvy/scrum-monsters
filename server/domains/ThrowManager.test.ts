import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ThrowManager } from './ThrowManager';
import { ScopedEventBus } from '../events';
import type { AvatarClass, Lobby, Player, TeamType } from '../../shared/gameEvents';
import type { MasteryTier } from '../../shared/classMasteryTypes';
import { THROW_RULES } from '../../shared/throwableTypes';

function player(id: string, over: Partial<Player> = {}): Player {
  return {
    id,
    name: id,
    avatar: 'warrior',
    avatarClass: 'warrior',
    team: 'developers' as TeamType,
    isHost: false,
    hasSubmittedScore: true,
    level: 1,
    ...over,
  };
}

function lobbyOf(id: string, players: Player[]): Lobby {
  return { id, players, gameMode: 'simple', gamePhase: 'battle' } as unknown as Lobby;
}

describe('ThrowManager', () => {
  let bus: ScopedEventBus;
  let t: number;
  let roll: number;
  let rng: ReturnType<typeof vi.fn<() => number>>;
  let lobbies: Map<string, Lobby>;
  let lobby: Lobby;
  let tiers: Map<string, MasteryTier>;
  let manager: ThrowManager;
  let thrown: any[];

  const get = (id: string) => lobby.players.find((p) => p.id === id)!;
  const add = (...players: Player[]) => lobby.players.push(...players);
  const toss = (from: string, to: string) => manager.attempt(from, { targetId: to, throwableId: 'tomato' }).outcome;
  /** A throw from a player who has never thrown, so no cooldown is in the way. */
  let fresh = 0;
  const freshToss = (to: string) => {
    const id = `extra${fresh++}`;
    add(player(id));
    return toss(id, to);
  };
  const phase = (newPhase: Lobby['gamePhase'], oldPhase: Lobby['gamePhase'] = lobby.gamePhase) => {
    lobby.gamePhase = newPhase;
    bus.emit('session:phase_changed', { lobbyId: lobby.id, oldPhase, newPhase });
  };

  beforeEach(() => {
    bus = new ScopedEventBus();
    t = 100_000;
    fresh = 0;
    // Above every block chance, so nothing blocks unless a test lowers it.
    roll = 0.99;
    rng = vi.fn(() => roll);
    lobby = lobbyOf('L', [player('ann'), player('bob'), player('cat')]);
    lobbies = new Map([[lobby.id, lobby]]);
    tiers = new Map();
    thrown = [];
    bus.on('simple:item_thrown', (p) => {
      thrown.push(p);
    });
    manager = new ThrowManager({
      eventBus: bus,
      getPlayerLobby: (playerId) =>
        [...lobbies.values()].find((l) => l.players.some((p) => p.id === playerId)) ?? null,
      getLobby: (lobbyId) => lobbies.get(lobbyId) ?? null,
      getMasteryTier: (_lobbyId, playerId, c: AvatarClass) => tiers.get(`${playerId}:${c}`) ?? 'Novice',
      now: () => t,
      rng,
    });
  });

  describe('eligibility', () => {
    it('lets a voted player hit a voted player and announces it once', () => {
      expect(toss('ann', 'bob')).toBe('hit');
      expect(thrown).toEqual([
        {
          lobbyId: 'L',
          throwId: expect.stringMatching(/^[0-9a-f]{16}$/),
          fromId: 'ann',
          targetId: 'bob',
          throwableId: 'tomato',
          outcome: 'hit',
        },
      ]);
    });

    it.each([
      ['a throw at yourself', () => {}, 'ann', 'ann'],
      ['an unvoted target', () => { get('bob').hasSubmittedScore = false; }, 'ann', 'bob'],
      ['an unvoted thrower', () => { get('ann').hasSubmittedScore = false; }, 'ann', 'bob'],
      ['a spectator target', () => { get('bob').team = 'spectators'; }, 'ann', 'bob'],
      ['an offline target', () => { lobby.offlinePlayerIds = ['bob']; }, 'ann', 'bob'],
      ['an unknown target', () => {}, 'ann', 'nobody'],
      ['an unknown thrower', () => {}, 'nobody', 'bob'],
      ['a target in another lobby', () => { lobbies.set('M', lobbyOf('M', [player('zed')])); }, 'ann', 'zed'],
      ['Battle mode', () => { lobby.gameMode = 'battle'; }, 'ann', 'bob'],
      ['throwing switched off', () => { lobby.estimationSettings = { scaleType: 'fibonacci', throwingEnabled: false }; }, 'ann', 'bob'],
      ['the lobby phase', () => { lobby.gamePhase = 'lobby'; }, 'ann', 'bob'],
      ['the next_level phase', () => { lobby.gamePhase = 'next_level'; }, 'ann', 'bob'],
      ['the victory phase', () => { lobby.gamePhase = 'victory'; }, 'ann', 'bob'],
      ['the game_over phase', () => { lobby.gamePhase = 'game_over'; }, 'ann', 'bob'],
    ])('ignores %s', (_name, arrange, from, to) => {
      arrange();
      expect(toss(from, to)).toBe('ignored');
      expect(thrown).toEqual([]);
      expect(rng).not.toHaveBeenCalled();
    });

    it('lets an unvoted spectator hit a voted player', () => {
      add(player('sue', { team: 'spectators', hasSubmittedScore: false }));
      expect(toss('sue', 'bob')).toBe('hit');
    });
  });

  describe('window', () => {
    it('is closed during the reveal countdown and reopens when it is cancelled', () => {
      lobby.revealCountdown = { startedAt: t, durationMs: 3000 };
      expect(toss('ann', 'bob')).toBe('ignored');
      lobby.revealCountdown = undefined;
      expect(toss('ann', 'bob')).toBe('hit');
    });

    it('opens in discussion only once the cards have flipped', () => {
      phase('discussion');
      t += THROW_RULES.flipLockMs - 1;
      expect(toss('ann', 'bob')).toBe('ignored');
      t += 1;
      expect(toss('ann', 'bob')).toBe('hit');
    });

    it('treats discussion with no recorded reveal time as open', () => {
      lobby.gamePhase = 'discussion';
      expect(toss('ann', 'bob')).toBe('hit');
    });

    it('counts a first vote cast in discussion', () => {
      get('bob').hasSubmittedScore = false;
      phase('discussion');
      t += THROW_RULES.flipLockMs;
      expect(toss('ann', 'bob')).toBe('ignored');
      get('bob').hasSubmittedScore = true;
      expect(toss('ann', 'bob')).toBe('hit');
    });
  });

  describe('limits', () => {
    it('holds each thrower to the server cooldown', () => {
      expect(toss('ann', 'bob')).toBe('hit');
      t += THROW_RULES.serverCooldownMs - 1;
      expect(toss('ann', 'bob')).toBe('ignored');
      t += 1;
      expect(toss('ann', 'bob')).toBe('hit');
    });

    it('turns the sixth hit inside the window into a miss, whoever throws it', () => {
      for (let i = 0; i < THROW_RULES.hitLimit; i++) expect(freshToss('bob')).toBe('hit');
      expect(freshToss('bob')).toBe('miss');
      expect(thrown).toHaveLength(THROW_RULES.hitLimit);
      t += THROW_RULES.hitWindowMs;
      expect(freshToss('bob')).toBe('miss');
      t += 1;
      expect(freshToss('bob')).toBe('hit');
    });

    it('caps a lobby at the burst, then refills', () => {
      // Enough targets that none of them reaches the hit limit.
      const targets = Array.from({ length: 10 }, (_, i) => `target${i}`);
      add(...targets.map((id) => player(id)));
      let n = 0;
      const next = () => freshToss(targets[n++ % targets.length]);
      for (let i = 0; i < THROW_RULES.lobbyBurst; i++) expect(next()).toBe('hit');
      expect(next()).toBe('ignored');
      t += 1000;
      for (let i = 0; i < THROW_RULES.lobbyPerSecond; i++) expect(next()).toBe('hit');
      expect(next()).toBe('ignored');
    });
  });

  describe('opting out', () => {
    it('gives a private miss: no event and no roll', () => {
      manager.setPreference('bob', false);
      expect(manager.attempt('ann', { targetId: 'bob', throwableId: 'pie' })).toEqual({ outcome: 'miss' });
      expect(thrown).toEqual([]);
      expect(rng).not.toHaveBeenCalled();
    });

    it('answers exactly like the hit limit, through the same checks', () => {
      manager.setPreference('cat', false);
      for (let i = 0; i < THROW_RULES.hitLimit; i++) freshToss('bob');
      add(player('dee'), player('eve'));
      rng.mockClear();
      thrown.length = 0;
      const capped = manager.attempt('dee', { targetId: 'bob', throwableId: 'mug' });
      const optedOut = manager.attempt('eve', { targetId: 'cat', throwableId: 'mug' });
      expect(optedOut).toStrictEqual(capped);
      expect(thrown).toEqual([]);
      expect(rng).not.toHaveBeenCalled();
      // Both refusals used the thrower's cooldown.
      expect(toss('dee', 'ann')).toBe('ignored');
      expect(toss('eve', 'ann')).toBe('ignored');
    });

    it('spends the lobby allowance on a refusal', () => {
      manager.setPreference('bob', false);
      for (let i = 0; i < THROW_RULES.lobbyBurst; i++) expect(freshToss('bob')).toBe('miss');
      expect(freshToss('bob')).toBe('ignored');
    });

    it('leaves the opted-out player free to throw', () => {
      manager.setPreference('ann', false);
      expect(toss('ann', 'bob')).toBe('hit');
    });

    it('takes effect again as soon as they opt back in', () => {
      manager.setPreference('bob', false);
      manager.setPreference('bob', true);
      expect(toss('ann', 'bob')).toBe('hit');
    });

    it('is ignored like anyone else when they have not voted', () => {
      manager.setPreference('bob', false);
      get('bob').hasSubmittedScore = false;
      expect(toss('ann', 'bob')).toBe('ignored');
    });

    it('does not store a preference for a player who is in no lobby', () => {
      manager.setPreference('late', false);
      add(player('late'));
      expect(toss('ann', 'late')).toBe('hit');
    });
  });
});
