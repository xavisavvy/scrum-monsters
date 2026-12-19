/**
 * Per-ticket staged finalize picks (Phase 57: D-21, D-28, D-29).
 *
 * Picks live on the client only. The host bar sends one finalize_estimate
 * with the staged picks; no new server state is involved.
 */
import { create } from 'zustand';
import { isValidEstimationScore, type EstimationSettings, type Lobby } from '@shared/gameEvents';
import {
  CONSENSUS_TEAMS,
  computeTeamStatuses,
  getPickKind,
  type ConsensusTeam,
  type TeamPicks,
  type TeamStatuses,
} from '@shared/teamConsensus';
import { getScoringOptions, getScoreDisplayText, toSubmittedScore } from '@/lib/estimationScale';

interface FinalizePicksState {
  ticketId: string | null;
  picks: TeamPicks;
  setPick: (ticketId: string, team: ConsensusTeam, value: number) => void;
  clearPick: (ticketId: string, team: ConsensusTeam) => void;
}

export const useFinalizePicks = create<FinalizePicksState>()((set) => ({
  ticketId: null,
  picks: {},
  setPick: (ticketId, team, value) =>
    set((s) => ({
      ticketId,
      picks: { ...(s.ticketId === ticketId ? s.picks : {}), [team]: value },
    })),
  clearPick: (ticketId, team) =>
    set((s) => {
      if (s.ticketId !== ticketId) return { ticketId, picks: {} };
      const next = { ...s.picks };
      delete next[team];
      return { picks: next };
    }),
}));

/** Published statuses for the current ticket, else computed from the rosters. */
export function selectTeamStatuses(lobby: Lobby): TeamStatuses {
  const published = lobby.discussionStatus;
  if (published && published.ticketId === lobby.currentTicket?.id) return published.teamStatuses;
  const fromTeams = [...(lobby.teams?.developers ?? []), ...(lobby.teams?.qa ?? [])];
  const roster = lobby.teams
    ? fromTeams
    : (lobby.players ?? []).filter((p) => p.team === 'developers' || p.team === 'qa');
  return computeTeamStatuses(roster);
}

export interface DeckCard {
  label: string;
  estimate: number;
}

export function buildDeck(settings?: EstimationSettings): DeckCard[] {
  return getScoringOptions(settings)
    .map((option) => ({
      label: getScoreDisplayText(option, settings),
      estimate: toSubmittedScore(option, settings) as number,
    }))
    .filter(({ estimate }) => isValidEstimationScore(estimate, settings));
}

/** D-29: a split or unsure team may pick any deck card. */
export function getValidPicks(
  statuses: TeamStatuses,
  picks: TeamPicks,
  deck: ReadonlyArray<number | DeckCard>,
): TeamPicks {
  const estimates = deck.map((d) => (typeof d === 'number' ? d : d.estimate));
  const out: TeamPicks = {};
  for (const team of CONSENSUS_TEAMS) {
    const kind = getPickKind(statuses, team);
    const pick = picks[team];
    if ((kind === 'voted' || kind === 'deck') && pick !== undefined && estimates.includes(pick)) {
      out[team] = pick;
    }
  }
  return out;
}

export function buildFinalizePayload(statuses: TeamStatuses, validPicks: TeamPicks): TeamPicks {
  const out: TeamPicks = {};
  for (const team of CONSENSUS_TEAMS) {
    const kind = getPickKind(statuses, team);
    if ((kind === 'voted' || kind === 'deck') && validPicks[team] !== undefined) {
      out[team] = validPicks[team];
    }
  }
  return out;
}
