import { useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useRevealCountdown } from '@/lib/hooks/useRevealCountdown';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useCanPerform } from '@/lib/permissions';
import { useViewport } from '@/lib/hooks/useViewport';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { PILL_BAR_CLASS, PILL_BAR_PADDING, usePillBar } from '@/lib/hooks/usePillBar';
import { RetroButton } from '@/components/ui/retro-button';
import { AbandonQuestModal } from '../AbandonQuestModal';
import { END_SESSION_MODAL } from '../gameModeCopy';
import { useSimpleRound } from './useSimpleRound';
import { ThrowSwitch } from './ThrowSwitch';
import { NudgeButton } from '../Nudge';

/**
 * Sticky host/co-host controls for the Simple screen (Phase 56 D-09).
 * Phase 57: Reveal cards (D-22/D-23), Advance Now and Finalize ticket
 * (D-21/D-28; one send carrying every staged team pick).
 * The rules and sends are in useSimpleRound; this is the desktop look of them.
 */
export function SimpleHostBar() {
  const canRunRound = useCanPerform('run_round');
  const canEndGame = useCanPerform('end_game');
  // Most players have no bar, so they skip its rules and its countdown too.
  return canRunRound || canEndGame ? <HostBar /> : null;
}

function HostBar() {
  const round = useSimpleRound();
  const emit = useWebSocket((s) => s.emit);
  const spectating = useGameState(
    (s) => s.currentLobby?.players?.find((p) => p.id === s.currentPlayer?.id)?.team === 'spectators',
  );
  const { viewportHeight } = useViewport();
  const isMobile = useIsMobile();
  const [showModal, setShowModal] = useState(false);
  const endRef = useRef<HTMLButtonElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const countdown = useRevealCountdown();
  const reduceMotion = useReducedMotion();

  const phase = round?.phase;
  const showReveal = !!round?.canRunRound && phase === 'battle';
  const showDiscussion = !!round?.canRunRound && phase === 'discussion';
  const showEnd = !!round?.canEndGame && (phase === 'battle' || phase === 'discussion');
  // The connection pill sits inside this bar, not over End Session.
  usePillBar(navRef, showReveal || showDiscussion || showEnd);

  if (!round || (!showReveal && !showDiscussion && !showEnd)) return null;

  const size = viewportHeight < 500 ? 'sm' : 'md';
  const { submitted, allVoted, autoReveal, allAgreed, ticketPick, canFinalize } = round;
  // D-22: pulse only when the host must act; with autoReveal on the countdown takes over.
  const pulse = allVoted && !autoReveal;

  const advanceHint = ticketPick
    ? 'No team is taking part. Finalize the ticket on the table.'
    : 'Advance Now unlocks when every team agrees.';

  const btn = 'min-h-[44px] flex-1 sm:flex-none';
  // D-22: one gold-bordered button on a phone. Before everyone has voted it is
  // the hand's, unless this host has no hand.
  const revealGold = isMobile && (allVoted || spectating) ? 'phone-primary' : '';
  const advanceGold = isMobile ? 'phone-primary' : '';

  return (
    <>
    <nav
      ref={navRef}
      aria-label="Host controls"
      className={`sticky bottom-0 z-30 w-full border-t-2 border-[#333366] ${PILL_BAR_CLASS} [--left-tools:52px] sm:[--left-tools:104px] max-sm:has-[[data-testid=nudge-button]]:min-h-[118px]`}
      style={{
        backgroundColor: '#16213e',
        paddingTop: '8px',
        paddingBottom: 'max(8px, var(--safe-bottom, 0px))',
        ...PILL_BAR_PADDING,
        paddingRight: 'max(16px, var(--safe-right, 0px), var(--pill-room))',
        // Phase 58: keep a notch from pushing the throwing switch onto a button.
        paddingLeft: 'max(16px, var(--pill-room), calc(var(--safe-left, 0px) + var(--left-tools)))',
      }}
    >
      <ThrowSwitch />
      {/* On a phone it takes the free corner by the switch: under it upright,
          beside it sideways. In the row it would push End Session down. */}
      {showReveal && countdown === null && isMobile && (
        <NudgeButton
          compact
          className="!absolute left-[max(8px,var(--safe-left,0px))] top-[64px] h-11 w-11 !p-0 sm:left-[calc(max(8px,var(--safe-left,0px))+52px)] sm:top-2 [&_span]:flex-col [&_span]:!gap-0"
        />
      )}
      <div className="max-w-3xl mx-auto flex flex-wrap justify-center gap-2">
        {showReveal && countdown === null && !isMobile && <NudgeButton />}
        {showReveal && countdown === null && (
          <div className="flex flex-col items-center flex-1 sm:flex-none">
            <motion.div
              className="w-full"
              animate={pulse && !reduceMotion ? { scale: [1, 1.05, 1] } : { scale: 1 }}
              transition={pulse && !reduceMotion ? { duration: 1, repeat: Infinity } : undefined}
            >
              <RetroButton
                variant="primary"
                size={size}
                className={`${btn} w-full ${revealGold} ${pulse ? 'ring-2 ring-green-400' : ''}`}
                data-pulse={pulse}
                disabled={submitted === 0}
                onClick={round.reveal}
              >
                Reveal cards
              </RetroButton>
            </motion.div>
            {submitted === 0 && <p className="text-xs text-gray-400 mt-1">Nobody has voted yet.</p>}
          </div>
        )}
        {showDiscussion && (
          <div className="flex flex-col items-center flex-1 sm:flex-none">
            <RetroButton
              variant="primary"
              size={size}
              className={`${btn} w-full ${advanceGold}`}
              disabled={!allAgreed}
              onClick={round.advance}
            >
              Advance Now
            </RetroButton>
            {!allAgreed && <p className="text-xs text-gray-400 mt-1">{advanceHint}</p>}
          </div>
        )}
        {showDiscussion && !allAgreed && !ticketPick && (
          <RetroButton
            variant="secondary"
            size={size}
            className={btn}
            disabled={!canFinalize}
            onClick={() => round.finalize()}
          >
            Finalize ticket
          </RetroButton>
        )}
        {showEnd && (
          <RetroButton
            ref={endRef}
            variant="accent"
            size={size}
            className={`${btn} sm:ml-auto`}
            onClick={() => setShowModal(true)}
          >
            End Session
          </RetroButton>
        )}
      </div>
    </nav>
      <AbandonQuestModal
        isOpen={showModal}
        onClose={() => {
          setShowModal(false);
          endRef.current?.focus();
        }}
        onConfirm={() => emit('abandon_quest')}
        title={END_SESSION_MODAL.title}
        body={END_SESSION_MODAL.body}
        confirmLabel={END_SESSION_MODAL.confirmLabel}
      />
    </>
  );
}
