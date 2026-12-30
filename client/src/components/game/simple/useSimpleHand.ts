import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useGameState, selectOwnHasSubmitted } from '@/lib/stores/useGameState';
import { VOTE_CONFIRM_TIMEOUT_MS } from '@/lib/hooks/useVoteSubmission';
import type { EstimationSettings, Lobby } from '@shared/gameEvents';
import { ESTIMATION_SCALES } from '@/lib/gameTypes';
import { getScoringOptions, toSubmittedScore } from '@/lib/estimationScale';
import { BREAK_VOTE, BREAK_VOTE_GLYPH } from '@shared/voteValue';

export type HandOption = number | string;

export interface SimpleHandState {
  /** A ticket is open and the viewer is a Developer or QA. */
  playing: boolean;
  ticketId: string | undefined;
  settings: EstimationSettings | undefined;
  options: HandOption[];
  /** Phase battle or discussion. */
  active: boolean;
  inDiscussion: boolean;
  /** The marked card: the unsent pick, else your vote. */
  current: HandOption | null;
  /** Your vote as far as this client knows; null with hasVoted true means unknown (after a reload). */
  baseline: HandOption | null;
  selected: HandOption | null;
  hasVoted: boolean;
  /** In discussion without a vote on this ticket to give: the server would refuse it. */
  joinedLate: boolean;
  confirmDisabled: boolean;
  pick: (option: HandOption) => void;
  /** Sends the pick. False when nothing was sent. */
  confirm: () => boolean;
  /** Drops an unsent pick. */
  clearPick: () => void;
}

const SEND_FAILED = "Couldn't send your vote. Try again.";

/** `5`, `M` (no points), `?`, or the cup glyph. */
export function handLabel(option: HandOption): string {
  return option === BREAK_VOTE ? BREAK_VOTE_GLYPH : String(option);
}

/** Whether every voter who is online has voted. */
export function everyOnlineVoterVoted(lobby: Lobby | null | undefined): boolean {
  const online = (lobby?.players ?? []).filter(
    (p) => p.team !== 'spectators' && !lobby?.offlinePlayerIds?.includes(p.id),
  );
  return online.length > 0 && online.every((p) => p.hasSubmittedScore);
}

/** Map a revealed vote back to the hand card that produced it. */
function optionForVote(
  vote: unknown,
  options: HandOption[],
  settings: Parameters<typeof getScoringOptions>[0],
): HandOption | null {
  if (vote === undefined || vote === null) return null;
  if (vote === '?' || vote === BREAK_VOTE) return vote as string;
  if (typeof vote !== 'number') return null;
  const direct = options.find((o) => o === vote);
  if (direct !== undefined) return direct;
  const mapping = settings?.customTshirtMapping ?? ESTIMATION_SCALES.tshirt.pointMapping;
  if (mapping) {
    const size = options.find((o) => typeof o === 'string' && mapping[o] === vote);
    if (size !== undefined) return size;
  }
  return null;
}

/**
 * The vote state of the Simple hand (Phase 57 D-11/D-20, Phase 67 D-07), apart
 * from what draws it, so a pick survives a change of layout. It reads no other
 * player's vote.
 */
export function useSimpleHand(
  { keepPickOnTimeout = false }: { keepPickOnTimeout?: boolean } = {},
): SimpleHandState {
  const emit = useWebSocket((s) => s.emit);
  const isConnected = useWebSocket((s) => s.isConnected);
  const settings = useGameState((s) => s.currentLobby?.estimationSettings);
  const ticketId = useGameState((s) => s.currentLobby?.currentTicket?.id);
  const gamePhase = useGameState((s) => s.currentLobby?.gamePhase);
  const playerTeam = useGameState((s) => s.currentPlayer?.team);
  const ownHasSubmitted = useGameState(selectOwnHasSubmitted);
  // Whether the server lets this player vote on the ticket now; undefined while it has not said.
  const mayVote = useGameState((s) => {
    const status = s.currentLobby?.discussionStatus;
    if (!status?.voterIds || status.ticketId !== s.currentLobby?.currentTicket?.id) return undefined;
    return !!s.currentPlayer && status.voterIds.includes(s.currentPlayer.id);
  });
  const ownScore = useGameState((s) => {
    const id = s.currentPlayer?.id;
    return s.currentLobby?.players?.find((p) => p.id === id)?.currentScore;
  });
  const playing = !!ticketId && playerTeam !== 'spectators';

  const [selected, setSelected] = useState<HandOption | null>(null);
  const [voted, setVoted] = useState<HandOption | null>(null);
  // A first battle vote awaiting the server's echo (estimation:vote_cast).
  const [pendingFirst, setPendingFirst] = useState(false);
  // A discussion re-vote awaiting the server's echo (estimation:discussion_vote_updated).
  const [pendingDisc, setPendingDisc] = useState<HandOption | null>(null);
  const prevSubmitted = useRef(!!ownHasSubmitted);
  const sawBattleFor = useRef<string | undefined>(undefined);
  // Read when the timer fires, so a change of either does not restart it.
  const keepPick = useRef(keepPickOnTimeout);
  const sent = useRef<HandOption | null>(null);
  // The card the timeout put back, until a late confirmation or a new vote.
  const restored = useRef<HandOption | null>(null);

  useEffect(() => {
    keepPick.current = keepPickOnTimeout;
  }, [keepPickOnTimeout]);

  // A new ticket starts from a clean hand, and so does a spectator who joins a team.
  useEffect(() => {
    setSelected(null);
    setVoted(null);
    setPendingFirst(false);
    setPendingDisc(null);
    restored.current = null;
  }, [ticketId, playing]);

  // Remember that this hand was present for the ticket's battle, as a voter:
  // the best guess for the moment before the server's list of voters arrives.
  // The hook may outlive the hand on screen, so it checks that itself.
  useEffect(() => {
    if (!playing) sawBattleFor.current = undefined;
    else if (gamePhase === 'battle') sawBattleFor.current = ticketId;
  }, [gamePhase, ticketId, playing]);

  // Server confirmed the first vote, or cleared it (D-31 team switch).
  useEffect(() => {
    const now = !!ownHasSubmitted;
    if (now) {
      setPendingFirst(false);
      const card = restored.current;
      restored.current = null;
      if (card !== null) setSelected((s) => (s === card ? null : s));
    }
    if (prevSubmitted.current && !now && gamePhase === 'battle') {
      setVoted(null);
      setSelected(null);
      setPendingFirst(false);
    }
    prevSubmitted.current = now;
  }, [ownHasSubmitted, gamePhase]);

  // An unconfirmed first vote stops showing as cast.
  useEffect(() => {
    if (!pendingFirst) return;
    const t = setTimeout(() => {
      setPendingFirst(false);
      if (!keepPick.current) {
        setVoted(null);
        return;
      }
      // `voted` stays: a late confirmation then still knows the card.
      const card = sent.current;
      restored.current = card;
      setSelected((s) => s ?? card);
      toast.error(SEND_FAILED);
    }, VOTE_CONFIRM_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [pendingFirst]);

  // The server's own score changed: it has answered our discussion re-vote.
  useEffect(() => {
    setPendingDisc(null);
  }, [ownScore]);

  useEffect(() => {
    if (pendingDisc === null) return;
    const t = setTimeout(() => setPendingDisc(null), VOTE_CONFIRM_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [pendingDisc]);

  const options: HandOption[] = [...getScoringOptions(settings), '?', BREAK_VOTE];
  const inDiscussion = gamePhase === 'discussion';
  const active = gamePhase === 'battle' || inDiscussion;

  // Votes are public in discussion: preselect the player's own revealed card.
  const revealed = inDiscussion ? optionForVote(ownScore, options, settings) : null;
  const baseline = inDiscussion
    ? (pendingDisc ?? revealed)
    : ownHasSubmitted || pendingFirst
      ? voted
      : null;
  const hasVoted = inDiscussion
    ? ownScore !== undefined || pendingDisc !== null
    : !!ownHasSubmitted || pendingFirst;
  const joinedLate =
    playing && inDiscussion && ownScore === undefined && !(mayVote ?? sawBattleFor.current === ticketId);
  const confirmDisabled = !playing || !active || selected === null || selected === baseline;

  const pick = (option: HandOption) => {
    if (!playing || !active) return;
    setSelected(option);
  };

  const confirm = () => {
    if (confirmDisabled || selected === null) return false;
    if (!isConnected) {
      toast.error(SEND_FAILED);
      return false;
    }
    emit(inDiscussion ? 'update_discussion_vote' : 'submit_score', {
      score: toSubmittedScore(selected, settings),
    });
    if (inDiscussion) setPendingDisc(selected);
    else {
      if (!ownHasSubmitted) setPendingFirst(true);
      setVoted(selected);
      sent.current = selected;
      restored.current = null;
    }
    setSelected(null);
    return true;
  };

  return {
    playing,
    ticketId,
    settings,
    options,
    active,
    inDiscussion,
    current: selected ?? baseline,
    baseline,
    selected,
    hasVoted,
    joinedLate,
    confirmDisabled,
    pick,
    confirm,
    clearPick: () => setSelected(null),
  };
}
