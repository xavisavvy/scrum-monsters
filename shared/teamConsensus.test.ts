import { describe, it, expect } from 'vitest';
import {
  CONSENSUS_TEAMS,
  computeTeamAgreement,
  computeTeamStatuses,
  isParticipating,
  allParticipatingAgreed,
  getPickKind,
  resolveTeamValues,
  missingPicks,
  sumTeamValues,
  needsTicketPick,
  finalizeStoryPoints,
  isFinalizeReady,
  type ConsensusVoter,
} from './teamConsensus';

const dev = (currentScore?: number | '?' | 'break'): ConsensusVoter => ({ team: 'developers', currentScore });
const qa = (currentScore?: number | '?' | 'break'): ConsensusVoter => ({ team: 'qa', currentScore });

describe('computeTeamAgreement', () => {
  it('is absent with no members', () => {
    expect(computeTeamAgreement([], 'qa')).toEqual({ status: 'absent', votedValues: [] });
  });
  it('is skipped when members have not voted', () => {
    expect(computeTeamAgreement([qa(), qa()], 'qa')).toEqual({ status: 'skipped', votedValues: [] });
  });
  it('is unsure when only ? votes exist', () => {
    const r = computeTeamAgreement([qa('?'), qa('?')], 'qa');
    expect(r.status).toBe('unsure');
    expect(r.value).toBeUndefined();
    expect(r.votedValues).toEqual([]);
  });
  it('is agreed ignoring ? voters', () => {
    expect(computeTeamAgreement([dev(3), dev(3), dev('?')], 'developers')).toEqual({
      status: 'agreed',
      value: 3,
      votedValues: [3],
    });
  });
  it('is split with unique ascending values', () => {
    const r = computeTeamAgreement([dev(8), dev(5), dev(8)], 'developers');
    expect(r.status).toBe('split');
    expect(r.votedValues).toEqual([5, 8]);
    expect(r.value).toBeUndefined();
  });
  it('ignores spectators and the other team', () => {
    const players = [dev(3), qa(8), { team: 'spectators', currentScore: 13 }];
    expect(computeTeamAgreement(players, 'developers').value).toBe(3);
    expect(computeTeamAgreement(players, 'qa').value).toBe(8);
  });
});

describe('computeTeamStatuses', () => {
  it('returns both teams', () => {
    const s = computeTeamStatuses([dev(3)]);
    expect(CONSENSUS_TEAMS).toEqual(['developers', 'qa']);
    expect(s.developers.status).toBe('agreed');
    expect(s.qa.status).toBe('absent');
  });
});

describe('isParticipating / allParticipatingAgreed', () => {
  const all = (p: ConsensusVoter[]) => allParticipatingAgreed(computeTeamStatuses(p));
  it('isParticipating', () => {
    expect(isParticipating({ status: 'unsure', votedValues: [] })).toBe(true);
    expect(isParticipating({ status: 'skipped', votedValues: [] })).toBe(false);
    expect(isParticipating({ status: 'absent', votedValues: [] })).toBe(false);
  });
  it('two teams agreeing on different values is agreed (D-04)', () => {
    expect(all([dev(3), qa(5)])).toBe(true);
  });
  it('split blocks (D-05)', () => {
    expect(all([dev(3), qa(5), qa(8)])).toBe(false);
  });
  it('skipped team does not block (D-12)', () => {
    expect(all([dev(3), qa()])).toBe(true);
  });
  it('absent team does not block', () => {
    expect(all([dev(3)])).toBe(true);
  });
  it('unsure blocks (D-09)', () => {
    expect(all([dev(3), qa('?')])).toBe(false);
  });
  it('both skipped or both absent is false', () => {
    expect(all([dev(), qa()])).toBe(false);
    expect(all([])).toBe(false);
  });
});

describe('getPickKind', () => {
  const kinds = (p: ConsensusVoter[]) => {
    const s = computeTeamStatuses(p);
    return [getPickKind(s, 'developers'), getPickKind(s, 'qa')];
  };
  it('maps each status', () => {
    expect(kinds([dev(3), qa(5), qa(8)])).toEqual(['locked', 'voted']);
    expect(kinds([dev(3), qa('?')])).toEqual(['locked', 'deck']);
    expect(kinds([dev(3)])).toEqual(['locked', 'none']);
  });
  it('skipped while the other team participates is none', () => {
    expect(kinds([dev(3), qa()])).toEqual(['locked', 'none']);
  });
  // D-16 replaces the per-team deck fallback (WR-04): skipped is always 'none'.
  it('D-16: both skipped -> none, host picks one ticket value', () => {
    expect(kinds([dev(), qa()])).toEqual(['none', 'none']);
    expect(needsTicketPick(computeTeamStatuses([dev(), qa()]))).toBe(true);
    const s = computeTeamStatuses([dev(), qa()]);
    expect(resolveTeamValues(s, { developers: 3, qa: 5 })).toEqual({});
    expect(missingPicks(s, {})).toEqual([]);
  });
  it('D-16: one skipped + one absent -> none', () => {
    expect(kinds([dev()])).toEqual(['none', 'none']);
    expect(needsTicketPick(computeTeamStatuses([dev()]))).toBe(true);
  });
});

describe('resolveTeamValues / missingPicks', () => {
  it('locked team ignores a forged pick (T-63-01)', () => {
    const s = computeTeamStatuses([dev(3), qa(5), qa(8)]);
    expect(resolveTeamValues(s, { developers: 13, qa: 8 })).toEqual({ developers: 3, qa: 8 });
  });
  it('none teams ignore picks (T-63-02)', () => {
    const s = computeTeamStatuses([dev(3), qa()]);
    expect(resolveTeamValues(s, { developers: 1, qa: 13 })).toEqual({ developers: 3 });
  });
  it('missingPicks lists voted/deck teams without a pick, in order', () => {
    const s = computeTeamStatuses([dev(3), dev(5), qa('?')]);
    expect(missingPicks(s, {})).toEqual(['developers', 'qa']);
    expect(missingPicks(s, { developers: 5 })).toEqual(['qa']);
    expect(missingPicks(s, { developers: 5, qa: 2 })).toEqual([]);
  });
});

describe('sumTeamValues', () => {
  it('sums defined values (D-01)', () => {
    expect(sumTeamValues({ developers: 5, qa: 8 })).toBe(13);
    expect(sumTeamValues({ developers: 5, qa: 5 })).toBe(10);
    expect(sumTeamValues({ qa: 3 })).toBe(3);
    expect(sumTeamValues({})).toBeUndefined();
  });
});

describe('D-16 ticket pick', () => {
  const st = (v: ConsensusVoter[]) => computeTeamStatuses(v);
  it('needsTicketPick', () => {
    expect(needsTicketPick(st([dev(), qa()]))).toBe(true);
    expect(needsTicketPick(st([dev()]))).toBe(true);
    // Every team absent (all reveal-roster members left or became spectators): still a ticket pick,
    // otherwise the discussion could never close.
    expect(needsTicketPick(st([]))).toBe(true);
    expect(needsTicketPick(st([dev(3), qa()]))).toBe(false);
    expect(needsTicketPick(st([dev(3), dev(5), qa()]))).toBe(false);
    expect(needsTicketPick(st([dev('?'), qa()]))).toBe(false);
  });
  it('finalizeStoryPoints', () => {
    expect(finalizeStoryPoints(st([dev(), qa()]), { storyPoints: 5 })).toBe(5);
    expect(finalizeStoryPoints(st([dev(), qa()]), { developers: 3, qa: 5 })).toBeUndefined();
    expect(finalizeStoryPoints(st([dev(3), qa(5), qa(8)]), { qa: 5 })).toBe(8);
    expect(finalizeStoryPoints(st([dev(3), qa()]), {})).toBe(3);
  });
  it('isFinalizeReady', () => {
    expect(isFinalizeReady(st([dev(), qa()]), {})).toBe(false);
    expect(isFinalizeReady(st([dev(), qa()]), { storyPoints: 5 })).toBe(true);
    expect(isFinalizeReady(st([dev(3), qa(5), qa(8)]), {})).toBe(false);
    expect(isFinalizeReady(st([dev(3), qa(5), qa(8)]), { qa: 5 })).toBe(true);
  });
});

describe('break card (D-12)', () => {
  it('counts like ? : only ?/break is unsure', () => {
    expect(computeTeamAgreement([dev('break'), dev('?')], 'developers').status).toBe('unsure');
  });
  it('is ignored when others agree', () => {
    expect(computeTeamAgreement([dev(5), dev('break')], 'developers')).toEqual({ status: 'agreed', value: 5, votedValues: [5] });
  });
  it('splits on the numeric votes only', () => {
    const r = computeTeamAgreement([dev(3), dev('break'), dev(8)], 'developers');
    expect(r.status).toBe('split');
    expect(r.votedValues).toEqual([3, 8]);
  });
});
