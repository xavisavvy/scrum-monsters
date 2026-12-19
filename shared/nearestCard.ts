/**
 * Table result maths (Phase 57: D-12, D-18, D-19, D-30).
 *
 * Pure helpers behind the per-team spread and result on the round table.
 *
 * - D-12: '?' and the break card never count toward the nearest card; the
 *   spread lists them after the numbers.
 * - D-18: on numeric scales the nearest card is the median of the numeric
 *   votes (mean of the two middles when even), rounded UP to the next card on
 *   the active scale; above the largest card it is the largest card.
 * - D-19: on the T-shirt scale it is the middle size of the sorted sizes (the
 *   larger one when the count is even), computed on size order through the
 *   active point mapping, never on raw points.
 * - D-30: a team whose agreement status is 'agreed' (a single counted vote
 *   included) is consensus, never "nearest".
 */

import { ESTIMATION_SCALES, type EstimationSettings } from './gameEvents';
import type { TeamAgreement } from './teamConsensus';
import { BREAK_VOTE_GLYPH, isBreakVote, type VoteValue } from './voteValue';

type Votes = ReadonlyArray<VoteValue | undefined>;

export interface NearestCard {
  points: number;
  label: string;
}

export type TeamResult =
  | { kind: 'consensus' | 'nearest'; points: number; label: string }
  | { kind: 'none' };

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function isTshirt(settings?: EstimationSettings): boolean {
  return settings?.scaleType === 'tshirt';
}

function tshirtMapping(settings?: EstimationSettings): Record<string, number> {
  return settings?.customTshirtMapping ?? ESTIMATION_SCALES.tshirt.pointMapping ?? {};
}

function sizeOrder(): string[] {
  return ESTIMATION_SCALES.tshirt.options.map(String);
}

/** Size index for a points value; first size in order wins on duplicates. */
function sizeIndexForPoints(points: number, settings?: EstimationSettings): number {
  const mapping = tshirtMapping(settings);
  return sizeOrder().findIndex((s) => mapping[s] === points);
}

function numericDeck(settings?: EstimationSettings): number[] {
  const scale = ESTIMATION_SCALES[settings?.scaleType ?? 'fibonacci'];
  return scale.options.filter(isNum).sort((a, b) => a - b);
}

export function voteLabel(vote: VoteValue, settings?: EstimationSettings): string {
  if (isBreakVote(vote)) return BREAK_VOTE_GLYPH;
  if (vote === '?') return '?';
  if (isTshirt(settings)) {
    const idx = sizeIndexForPoints(vote, settings);
    if (idx >= 0) return sizeOrder()[idx];
  }
  return String(vote);
}

export function countBreakVotes(votes: Votes): number {
  return votes.filter(isBreakVote).length;
}

export function formatVoteSpread(votes: Votes, settings?: EstimationSettings): string {
  const numbers = votes.filter(isNum);
  const questions = votes.filter((v) => v === '?').length;
  const breaks = countBreakVotes(votes);
  if (numbers.length + questions + breaks === 0) return 'No votes';

  const tshirt = isTshirt(settings);
  const sortKey = (n: number): [number, number] => {
    if (!tshirt) return [0, n];
    const idx = sizeIndexForPoints(n, settings);
    return idx >= 0 ? [0, idx] : [1, n];
  };
  const sorted = [...numbers].sort((a, b) => {
    const [ga, ka] = sortKey(a);
    const [gb, kb] = sortKey(b);
    return ga - gb || ka - kb;
  });

  const parts: string[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j < sorted.length && sorted[j] === sorted[i]) j++;
    parts.push(`${voteLabel(sorted[i], settings)} ×${j - i}`);
    i = j;
  }
  if (questions > 0) parts.push(`? ×${questions}`);
  if (breaks > 0) parts.push(`${BREAK_VOTE_GLYPH} ×${breaks}`);
  return parts.join(', ');
}

export function computeNearestCard(votes: Votes, settings?: EstimationSettings): NearestCard | undefined {
  const numbers = votes.filter(isNum);
  if (numbers.length === 0) return undefined;

  if (isTshirt(settings)) {
    const sizes = sizeOrder();
    const mapping = tshirtMapping(settings);
    const indices = numbers
      .map((n) => sizeIndexForPoints(n, settings))
      .filter((i) => i >= 0)
      .sort((a, b) => a - b);
    if (indices.length === 0) return undefined;
    const size = sizes[indices[Math.floor(indices.length / 2)]];
    return { label: size, points: mapping[size] };
  }

  const sorted = [...numbers].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const deck = numericDeck(settings);
  if (deck.length === 0) return undefined;
  const card = deck.find((c) => c >= median) ?? deck[deck.length - 1];
  return { points: card, label: String(card) };
}

export function describeTeamResult(
  agreement: TeamAgreement,
  votes: Votes,
  settings?: EstimationSettings,
): TeamResult {
  if (agreement.status === 'agreed' && isNum(agreement.value)) {
    return { kind: 'consensus', points: agreement.value, label: voteLabel(agreement.value, settings) };
  }
  if (agreement.status === 'split') {
    const nearest = computeNearestCard(votes, settings);
    return nearest ? { kind: 'nearest', ...nearest } : { kind: 'none' };
  }
  return { kind: 'none' };
}
