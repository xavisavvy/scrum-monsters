import { describe, it, expect } from 'vitest';
import type { Lobby, Player } from '@shared/gameEvents';
import { getThrowReason, hasVoted } from './throwEligibility';

function player(id: string, over: Partial<Player> = {}): Player {
  return { id, name: id, team: 'developers', hasSubmittedScore: true, ...over } as Player;
}

function lobby(over: Partial<Lobby> = {}): Lobby {
  return { id: 'l', gamePhase: 'battle', ...over } as Lobby;
}

type Input = Parameters<typeof getThrowReason>[0];

function reason(over: Partial<Input> = {}) {
  return getThrowReason({
    lobby: lobby(),
    viewer: player('me'),
    target: player('sam'),
    flipLocked: false,
    coolingDown: false,
    ...over,
  });
}

const unvoted = { hasSubmittedScore: false, currentScore: undefined };

describe('hasVoted', () => {
  it('counts a submitted score', () => {
    expect(hasVoted({ hasSubmittedScore: true })).toBe(true);
  });

  it('counts a score first cast in discussion (currentScore without the flag)', () => {
    expect(hasVoted({ hasSubmittedScore: false, currentScore: 5 })).toBe(true);
  });

  it('counts a zero score', () => {
    expect(hasVoted({ hasSubmittedScore: false, currentScore: 0 })).toBe(true);
  });

  it('is false with neither', () => {
    expect(hasVoted({ hasSubmittedScore: false })).toBe(false);
  });
});

describe('getThrowReason', () => {
  it('is null when ready', () => {
    expect(reason()).toBeNull();
  });

  it('is null when ready in discussion', () => {
    expect(reason({ lobby: lobby({ gamePhase: 'discussion' }) })).toBeNull();
  });

  it('is open when the throwing setting is absent or true', () => {
    for (const throwingEnabled of [undefined, true]) {
      const l = lobby({ estimationSettings: { scaleType: 'fibonacci', throwingEnabled } });
      expect(reason({ lobby: l })).toBeNull();
    }
  });

  it('says throwing is off', () => {
    const l = lobby({ estimationSettings: { scaleType: 'fibonacci', throwingEnabled: false } });
    expect(reason({ lobby: l })).toBe('Throwing is off');
  });

  it('says cards are flipping during the countdown', () => {
    const l = lobby({ revealCountdown: { startedAt: 0, durationMs: 3000 } });
    expect(reason({ lobby: l })).toBe('Cards flipping');
  });

  it('ignores a countdown left over from the automatic reveal', () => {
    const l = lobby({ gamePhase: 'discussion', revealCountdown: { startedAt: 0, durationMs: 3000 } });
    expect(reason({ lobby: l })).toBeNull();
  });

  it('says cards are flipping while flip locked', () => {
    expect(reason({ flipLocked: true })).toBe('Cards flipping');
  });

  it.each(['lobby', 'scoring', 'reveal', 'victory', 'next_level', 'game_over'] as const)(
    'says cards are flipping in the %s phase',
    (gamePhase) => {
      expect(reason({ lobby: lobby({ gamePhase }) })).toBe('Cards flipping');
    },
  );

  it('asks a voter to vote first', () => {
    expect(reason({ viewer: player('me', unvoted) })).toBe('Vote to throw');
  });

  it('lets an unvoted spectator throw', () => {
    expect(reason({ viewer: player('me', { team: 'spectators', ...unvoted }) })).toBeNull();
  });

  it('says an offline target is away', () => {
    expect(reason({ lobby: lobby({ offlinePlayerIds: ['sam'] }) })).toBe('Away');
  });

  it('says an unvoted target is still voting', () => {
    expect(reason({ target: player('sam', unvoted) })).toBe('Still voting');
  });

  it('counts a target who first voted in discussion', () => {
    const target = player('sam', { hasSubmittedScore: false, currentScore: 8 });
    expect(reason({ lobby: lobby({ gamePhase: 'discussion' }), target })).toBeNull();
  });

  it('says one moment during the cooldown', () => {
    expect(reason({ coolingDown: true })).toBe('One moment…');
  });

  it('takes the first matching row: the switch beats every other reason', () => {
    const l = lobby({
      gamePhase: 'reveal',
      offlinePlayerIds: ['sam'],
      estimationSettings: { scaleType: 'fibonacci', throwingEnabled: false },
    });
    const all = {
      lobby: l,
      viewer: player('me', unvoted),
      target: player('sam', unvoted),
      flipLocked: true,
      coolingDown: true,
    };
    expect(reason(all)).toBe('Throwing is off');
  });

  it('orders the remaining rows: flipping, vote, away, still voting, cooldown', () => {
    const offline = lobby({ offlinePlayerIds: ['sam'] });
    const viewer = player('me', unvoted);
    const target = player('sam', unvoted);
    const base = { lobby: offline, viewer, target, coolingDown: true };
    expect(reason({ ...base, flipLocked: true })).toBe('Cards flipping');
    expect(reason(base)).toBe('Vote to throw');
    expect(reason({ ...base, viewer: player('me') })).toBe('Away');
    expect(reason({ ...base, viewer: player('me'), lobby: lobby() })).toBe('Still voting');
  });
});
