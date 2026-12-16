/**
 * Per-team consensus rule (Phase 63: D-04, D-12, D-15, D-16).
 *
 * This is the only place the per-team agreement rule lives. The server
 * (EstimationManager) and the client (finalize panel, Discussion screen) both
 * call it, so the two can never drift. Every status is a pure function of
 * `players[].team` and `players[].currentScore`.
 *
 * - '?' voters never count toward agreement (same as computeTeamScores).
 * - A team with members but no votes is 'skipped' (D-12) and never blocks.
 * - A team with no members is 'absent' (D-15).
 * - D-16: when nobody takes part, the host picks one ticket value (needsTicketPick).
 */

export type ConsensusTeam = 'developers' | 'qa';

export const CONSENSUS_TEAMS: readonly ConsensusTeam[] = ['developers', 'qa'];

export type TeamStatus = 'agreed' | 'split' | 'unsure' | 'skipped' | 'absent';

export interface TeamAgreement {
  status: TeamStatus;
  /** Set only when status === 'agreed'. */
  value?: number;
  /** Unique numeric votes, ascending; [] for unsure/skipped/absent. */
  votedValues: number[];
}

export type TeamStatuses = Record<ConsensusTeam, TeamAgreement>;

/** Host picks per team; also used for resolved team values. */
export interface TeamPicks {
  developers?: number;
  qa?: number;
}

export type PickKind = 'locked' | 'voted' | 'deck' | 'none';

/** Structural, so `Player` and roster-filtered server players satisfy it. */
export interface ConsensusVoter {
  team: string;
  currentScore?: number | '?';
}

export function computeTeamAgreement(
  players: readonly ConsensusVoter[],
  team: ConsensusTeam,
): TeamAgreement {
  const members = players.filter((p) => p.team === team);
  if (members.length === 0) return { status: 'absent', votedValues: [] };

  const voters = members.filter((p) => p.currentScore !== undefined);
  if (voters.length === 0) return { status: 'skipped', votedValues: [] };

  const numeric = voters
    .map((p) => p.currentScore)
    .filter((s): s is number => typeof s === 'number');
  if (numeric.length === 0) return { status: 'unsure', votedValues: [] };

  const votedValues = Array.from(new Set(numeric)).sort((a, b) => a - b);
  if (votedValues.length === 1) {
    return { status: 'agreed', value: votedValues[0], votedValues };
  }
  return { status: 'split', votedValues };
}

export function computeTeamStatuses(players: readonly ConsensusVoter[]): TeamStatuses {
  return {
    developers: computeTeamAgreement(players, 'developers'),
    qa: computeTeamAgreement(players, 'qa'),
  };
}

/** A team that voted in some way: agreed, split or unsure. */
export function isParticipating(agreement: TeamAgreement): boolean {
  return (
    agreement.status === 'agreed' ||
    agreement.status === 'split' ||
    agreement.status === 'unsure'
  );
}

/** True when at least one team participates and none of them is split or unsure. */
export function allParticipatingAgreed(statuses: TeamStatuses): boolean {
  const participating = CONSENSUS_TEAMS.filter((t) => isParticipating(statuses[t]));
  return participating.length > 0 && participating.every((t) => statuses[t].status === 'agreed');
}

export function getPickKind(statuses: TeamStatuses, team: ConsensusTeam): PickKind {
  switch (statuses[team].status) {
    case 'agreed':
      return 'locked';
    case 'split':
      return 'voted';
    case 'unsure':
      return 'deck';
    case 'absent':
      return 'none';
    case 'skipped': {
      // No-deadlock rule: when nobody participates, skipped teams pick from
      // the deck so the host can always close the ticket.
      const anyParticipating = CONSENSUS_TEAMS.some((t) => isParticipating(statuses[t]));
      return anyParticipating ? 'none' : 'deck';
    }
  }
}

export function resolveTeamValues(statuses: TeamStatuses, picks: TeamPicks = {}): TeamPicks {
  const out: TeamPicks = {};
  for (const team of CONSENSUS_TEAMS) {
    const kind = getPickKind(statuses, team);
    if (kind === 'locked') out[team] = statuses[team].value;
    else if (kind === 'voted' || kind === 'deck') out[team] = picks[team];
  }
  return out;
}

export function missingPicks(statuses: TeamStatuses, picks: TeamPicks = {}): ConsensusTeam[] {
  return CONSENSUS_TEAMS.filter((team) => {
    const kind = getPickKind(statuses, team);
    return (kind === 'voted' || kind === 'deck') && picks[team] === undefined;
  });
}

export function sumTeamValues(values: TeamPicks): number | undefined {
  const defined = CONSENSUS_TEAMS.map((t) => values[t]).filter(
    (v): v is number => typeof v === 'number',
  );
  if (defined.length === 0) return undefined;
  return defined.reduce((a, b) => a + b, 0);
}

/** Host picks at finalize. */
export interface FinalizePicks extends TeamPicks {
  /** D-16: the one ticket value when no team is taking part. */
  storyPoints?: number;
}

/** D-16: nobody is taking part, so the host picks one value for the whole ticket. */
export function needsTicketPick(statuses: TeamStatuses): boolean {
  const anyParticipating = CONSENSUS_TEAMS.some((t) => isParticipating(statuses[t]));
  return !anyParticipating && CONSENSUS_TEAMS.some((t) => statuses[t].status === 'skipped');
}

export function finalizeStoryPoints(
  statuses: TeamStatuses,
  picks: FinalizePicks = {},
): number | undefined {
  if (needsTicketPick(statuses)) return picks.storyPoints;
  return sumTeamValues(resolveTeamValues(statuses, picks));
}

export function isFinalizeReady(statuses: TeamStatuses, picks: FinalizePicks = {}): boolean {
  if (needsTicketPick(statuses)) return picks.storyPoints !== undefined;
  return (
    missingPicks(statuses, picks).length === 0 &&
    finalizeStoryPoints(statuses, picks) !== undefined
  );
}
