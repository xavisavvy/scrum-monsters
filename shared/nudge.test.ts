import { describe, expect, it } from 'vitest';
import { nudgeState } from './nudge';

const player = (id: string, extra = {}) => ({ id, team: 'developers', hasSubmittedScore: false, ...extra });
const state = (gamePhase: string, players: object[], offlinePlayerIds: string[] = []) =>
  nudgeState({ gamePhase, players, offlinePlayerIds } as any);

describe('nudgeState', () => {
  it('waits for ready marks in the lobby, spectators included, and skips players who are offline', () => {
    expect(
      state('lobby', [player('a', { isReady: true }), player('b'), player('s', { team: 'spectators' }), player('off')], ['off']),
    ).toEqual({ reason: 'ready', total: 3, waitingIds: ['b', 's'] });
  });

  it('waits for votes in a round, never for spectators', () => {
    expect(
      state('battle', [player('a', { hasSubmittedScore: true }), player('b'), player('s', { team: 'spectators' })]),
    ).toEqual({ reason: 'vote', total: 2, waitingIds: ['b'] });
  });

  it('has nobody to wait for in other phases', () => {
    expect(state('discussion', [player('a')])).toBeNull();
    expect(nudgeState(null)).toBeNull();
  });
});
