import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { toast } from 'sonner';
import { RetroButton } from '@/components/ui/retro-button';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useGameState, selectOwnHasSubmitted } from '@/lib/stores/useGameState';
import { useCanPerform } from '@/lib/permissions';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { useRevealCountdown } from '@/lib/hooks/useRevealCountdown';
import type { Lobby } from '@shared/gameEvents';
import { ESTIMATION_SCALES } from '@/lib/gameTypes';
import { getScoringOptions, getScoreDisplayText, toSubmittedScore } from '@/lib/estimationScale';
import { BREAK_VOTE, BREAK_VOTE_LABEL } from '@shared/voteValue';
import { BreakGlyph } from './BreakGlyph';

type HandOption = number | string;

/** How long an unconfirmed vote may show as cast before the hand reverts to server state (WR-04). */
export const VOTE_CONFIRM_TIMEOUT_MS = 3000;

const JOINED_LATE_NOTE = 'You joined during this ticket. You can vote on the next one.';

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
 * Simple mode's deck (Phase 57 D-15): a hand of cards under the table. Fanned on wide
 * screens, a 4-column grid on phones. Stays open after voting so a vote can be changed
 * quietly (D-11), includes the break card (D-12) and re-votes after reveal (D-20).
 */
export function SimpleHand() {
  const emit = useWebSocket((s) => s.emit);
  const isConnected = useWebSocket((s) => s.isConnected);
  const estimationSettings = useGameState((s) => s.currentLobby?.estimationSettings);
  const ticketId = useGameState((s) => s.currentLobby?.currentTicket?.id);
  const gamePhase = useGameState((s) => s.currentLobby?.gamePhase);
  const playerTeam = useGameState((s) => s.currentPlayer?.team);
  const ownHasSubmitted = useGameState(selectOwnHasSubmitted);
  const ownScore = useGameState((s) => {
    const id = s.currentPlayer?.id;
    return s.currentLobby?.players?.find((p) => p.id === id)?.currentScore;
  });
  const prefersReducedMotion = useReducedMotion();
  const isMobile = useIsMobile();
  const canRunRound = useCanPerform('run_round');
  const allVoted = useGameState((s) => everyOnlineVoterVoted(s.currentLobby));
  const countdown = useRevealCountdown();

  const [selected, setSelected] = useState<HandOption | null>(null);
  const [voted, setVoted] = useState<HandOption | null>(null);
  // A first battle vote awaiting the server's echo (estimation:vote_cast).
  const [pendingFirst, setPendingFirst] = useState(false);
  // A discussion re-vote awaiting the server's echo (estimation:discussion_vote_updated).
  const [pendingDisc, setPendingDisc] = useState<HandOption | null>(null);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const prevSubmitted = useRef(!!ownHasSubmitted);
  const sawBattleFor = useRef<string | undefined>(undefined);

  // A new ticket starts from a clean hand.
  useEffect(() => {
    setSelected(null);
    setVoted(null);
    setPendingFirst(false);
    setPendingDisc(null);
  }, [ticketId]);

  // Remember that this hand was present for the ticket's battle (i.e. as a voter).
  useEffect(() => {
    if (gamePhase === 'battle') sawBattleFor.current = ticketId;
  }, [gamePhase, ticketId]);

  // Server confirmed the first vote, or cleared it (D-31 team switch).
  useEffect(() => {
    const now = !!ownHasSubmitted;
    if (now) setPendingFirst(false);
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
      setVoted(null);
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

  if (!ticketId || playerTeam === 'spectators') return null;

  const options: HandOption[] = [...getScoringOptions(estimationSettings), '?', BREAK_VOTE];
  const active = gamePhase === 'battle' || gamePhase === 'discussion';

  const inDiscussion = gamePhase === 'discussion';
  // Votes are public in discussion: preselect the player's own revealed card.
  const revealed = inDiscussion ? optionForVote(ownScore, options, estimationSettings) : null;
  const baseline = inDiscussion
    ? (pendingDisc ?? revealed)
    : ownHasSubmitted || pendingFirst
      ? voted
      : null;
  const current = selected ?? baseline;
  const hasVoted = inDiscussion
    ? ownScore !== undefined || pendingDisc !== null
    : !!ownHasSubmitted || pendingFirst;
  const joinedLate = inDiscussion && sawBattleFor.current !== ticketId && ownScore === undefined;

  if (joinedLate) {
    return (
      <p className="text-center text-sm text-muted-foreground" data-hint-target="vote-cards">
        {JOINED_LATE_NOTE}
      </p>
    );
  }

  const confirmLabel = hasVoted ? 'Change vote' : 'Cast vote';
  const confirmDisabled = !active || selected === null || selected === baseline;

  const pick = (option: HandOption) => {
    if (!active) return;
    setSelected(option);
  };

  const confirm = () => {
    if (confirmDisabled || selected === null) return;
    if (!isConnected) {
      toast.error("Couldn't send your vote. Try again.");
      return;
    }
    const event = gamePhase === 'discussion' ? 'update_discussion_vote' : 'submit_score';
    emit(event, { score: toSubmittedScore(selected, estimationSettings) });
    if (inDiscussion) setPendingDisc(selected);
    else {
      if (!ownHasSubmitted) setPendingFirst(true);
      setVoted(selected);
    }
    setSelected(null);
  };

  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    let next = -1;
    if (e.key === 'ArrowRight') next = (index + 1) % options.length;
    else if (e.key === 'ArrowLeft') next = (index - 1 + options.length) % options.length;
    if (next >= 0) {
      e.preventDefault();
      refs.current[next]?.focus();
    }
  };

  const mid = (options.length - 1) / 2;
  // D-22: the gold border moves to the host's next step (in the host bar) once
  // there is one.
  const hostsStep =
    canRunRound && (inDiscussion || (gamePhase === 'battle' && allVoted && countdown === null));

  return (
    <div className="space-y-3" data-hint-target="vote-cards" data-reduced-motion={prefersReducedMotion ? 'true' : undefined}>
      <div role="group" aria-label="Your cards" className="score-hand" key={ticketId}>
        {options.map((option, i) => {
          const isBreak = option === BREAK_VOTE;
          const isSelected = current === option;
          const isVoted = baseline === option;
          const rotate = Math.max(-12, Math.min(12, (i - mid) * 2));
          return (
            <button
              key={String(option)}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              className="score-hand-card"
              aria-pressed={isSelected}
              aria-disabled={!active ? 'true' : undefined}
              aria-label={isBreak ? BREAK_VOTE_LABEL : undefined}
              title={isBreak ? BREAK_VOTE_LABEL : undefined}
              data-option={String(option)}
              data-voted={isVoted ? 'true' : undefined}
              onClick={() => pick(option)}
              onKeyDown={(e) => onKeyDown(e, i)}
              style={{ ['--fan-rotate' as string]: `${rotate}deg` }}
            >
              {isBreak ? <BreakGlyph /> : getScoreDisplayText(option, estimationSettings)}
            </button>
          );
        })}
      </div>
      <div className="text-center" data-hint-target="vote-submit">
        <RetroButton
          onClick={confirm}
          disabled={confirmDisabled}
          variant="accent"
          className={`px-8 min-h-[44px] ${isMobile && !hostsStep ? 'phone-primary' : ''}`}
        >
          {confirmLabel}
        </RetroButton>
      </div>
    </div>
  );
}
