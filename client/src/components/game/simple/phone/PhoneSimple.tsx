import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { usePhoneToastArea } from '@/lib/hooks/usePhoneToastArea';
import { ignoreTapsBriefly } from '@/lib/utils/ignoreTaps';
import { usePillBar } from '@/lib/hooks/usePillBar';
import { useGameState } from '@/lib/stores/useGameState';
import { PlayerActionConfirm } from '../../PlayerActionConfirm';
import type { PlayerQuestion } from '../../usePlayerActions';
import type { SeatTeam } from '../table/tableGeometry';
import { ThrowLayer } from '../table/ThrowLayer';
import { ThrowAnnouncement } from '../ThrowAnnouncement';
import type { SimpleHandState } from '../useSimpleHand';
import { useSimpleRound } from '../useSimpleRound';
import { PhoneCards } from './PhoneCards';
import { PhoneHeader } from './PhoneHeader';
import { PhoneResults } from './PhoneResults';
import { PhoneRoundButtons } from './PhoneRoundButtons';
import { PhoneStatus } from './PhoneStatus';
import { PhoneTable } from './PhoneTable';
import { PhoneVotedLine } from './PhoneVotedLine';
import { phoneView } from './phoneView';
import { PlayerPanel } from './PlayerPanel';
import { PlayersList } from './PlayersList';
import { SimpleMenu } from './SimpleMenu';
import { TicketPanel } from './TicketPanel';
import type { PhonePanel } from './types';
import { WatchingButton } from './WatchingButton';
import { WatchingList } from './WatchingList';
import './phone-simple.css';

// Their props stay the same while a card is picked, so a pick draws none of them.
const MemoHeader = memo(PhoneHeader);
const MemoTable = memo(PhoneTable);
const MemoWatchingButton = memo(WatchingButton);
const MemoMenu = memo(SimpleMenu);
const MemoThrowLayer = memo(ThrowLayer);
const MemoPlayerPanel = memo(PlayerPanel);
const MemoPlayersList = memo(PlayersList);
const MemoWatchingList = memo(WatchingList);
const MemoTicketPanel = memo(TicketPanel);

interface Asked {
  player: { id: string; name: string };
  /** null = closed. The player stays, for the dialog that fades out. */
  question: PlayerQuestion | null;
}

/**
 * The Simple round on a phone (Phase 67): one grid for both orientations,
 * arranged by phone-simple.css, so turning the phone remounts nothing.
 */
export function PhoneSimple({ hand, announcement }: {
  /** Held by SimpleScreen, so a pick survives a change of layout. */
  hand: SimpleHandState;
  announcement: string;
}) {
  const round = useSimpleRound();
  const phase = useGameState((s) => s.currentLobby?.gamePhase);
  // Whether it runs, not how far it is: the clock renders its reader four times a second.
  const counting = useGameState(
    (s) => s.currentLobby?.gamePhase === 'battle' && !!s.currentLobby.revealCountdown,
  );
  const watchers = useGameState(
    (s) => s.currentLobby?.players?.filter((p) => p.team === 'spectators').length ?? 0,
  );

  const rootRef = useRef<HTMLElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  usePhoneToastArea(tableRef);
  usePillBar(pillRef);

  useEffect(() => {
    document.body.classList.add('battle-mode-no-scroll');
    return () => document.body.classList.remove('battle-mode-no-scroll');
  }, []);

  // --- the cards ---

  /** The phase the cards were opened again in, so a reveal closes them at once. */
  const [reopenedIn, setReopenedIn] = useState<typeof phase | null>(null);
  const [lineTakesFocus, setLineTakesFocus] = useState(false);
  const reopened = reopenedIn != null && reopenedIn === phase;
  const { state, cards, viewer } = phoneView({
    phase,
    counting,
    playing: hand.playing,
    hasVoted: hand.hasVoted,
    reopened,
    canRunRound: !!round?.canRunRound,
  });

  const openCards = () => {
    setReopenedIn(phase);
    setLineTakesFocus(false);
  };
  const closeCards = () => {
    setReopenedIn(null);
    setLineTakesFocus(state !== 'discussion');
  };

  // The reveal drops a pick that was never sent.
  const { clearPick } = hand;
  const stateBefore = useRef(state);
  useLayoutEffect(() => {
    const before = stateBefore.current;
    stateBefore.current = state;
    if (before === state || (state !== 'countdown' && state !== 'discussion')) return;
    setReopenedIn(null);
    setLineTakesFocus(false);
    clearPick();
  }, [state, clearPick]);

  // --- the ticket's own number, when no team takes part ---

  const ticketId = round?.ticketId ?? null;
  const [ticketPick, setTicketPick] = useState<{ ticketId: string | null; value: number | null }>();
  const ticketValue = ticketPick?.ticketId === ticketId ? (ticketPick?.value ?? null) : null;

  // --- panels: one at a time ---

  const [panel, setPanel] = useState<PhonePanel | null>(null);
  const [asked, setAsked] = useState<Asked>({ player: { id: '', name: '' }, question: null });
  const anyOpen = useRef(false);
  anyOpen.current = panel !== null || asked.question !== null;
  /** What opened the first of a chain of panels. */
  const opener = useRef<HTMLElement | null>(null);
  /** Opens the next panel of the chain, once the one before it is gone. */
  const next = useRef<(() => void) | null>(null);

  const focusTable = useCallback(() => {
    rootRef.current
      ?.querySelector<HTMLElement>('[data-testid="phone-table"]')
      ?.focus({ preventScroll: true });
  }, []);

  const openPanel = useCallback((opened: PhonePanel) => {
    // Some of a panel's buttons act without asking, and one may lie under the finger.
    ignoreTapsBriefly();
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    next.current = null;
    setPanel(opened);
  }, []);
  const openPlayer = useCallback((playerId: string) => openPanel({ kind: 'player', playerId }), [openPanel]);
  const openPlayers = useCallback((team: SeatTeam) => openPanel({ kind: 'players', team }), [openPanel]);
  const openWatching = useCallback(() => openPanel({ kind: 'watching' }), [openPanel]);
  const openTicket = useCallback(() => openPanel({ kind: 'ticket' }), [openPanel]);

  const closePanel = useCallback(() => {
    next.current = null;
    setPanel(null);
  }, []);
  const closeQuestion = useCallback(() => setAsked((a) => ({ ...a, question: null })), []);
  const onTicketOpenChange = useCallback((open: boolean) => {
    if (!open) closePanel();
  }, [closePanel]);
  // Rows and actions close their panel first, so these come last and win.
  const pickPlayer = useCallback((playerId: string) => {
    next.current = () => setPanel({ kind: 'player', playerId });
  }, []);
  const ask = useCallback((player: Asked['player'], question: PlayerQuestion) => {
    next.current = () => setAsked({ player, question });
  }, []);

  const onPanelClosed = useCallback((e: Event) => {
    e.preventDefault();
    // Something else is open by now, and the focus is its own.
    if (anyOpen.current) return;
    if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
    else focusTable();
    const open = next.current;
    next.current = null;
    if (open) window.setTimeout(open, 0);
  }, [focusTable]);

  // --- focus that a change of state would drop on the body ---

  const focused = useRef<Element | null>(null);
  const shown = useRef({ state, cards });
  // After the effects of the parts, which may take the focus themselves.
  useEffect(() => {
    const before = shown.current;
    shown.current = { state, cards };
    if (before.state === state && before.cards === cards) return;
    const root = rootRef.current;
    if (!root || (document.activeElement && document.activeElement !== document.body)) return;
    if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
    const revealed = state === 'discussion' && before.state !== 'discussion';
    // Nothing here had it, so nothing was lost.
    if (!revealed && !focused.current) return;
    focused.current = null;

    let goTo: HTMLElement | null = null;
    if (cards) goTo = root.querySelector('[data-testid="vote-button"][aria-pressed="true"]');
    else if (state === 'discussion' && !revealed) goTo = root.querySelector('[data-testid="change-vote"]');
    if (goTo) goTo.focus({ preventScroll: true });
    else focusTable();
  }, [state, cards, focusTable]);

  // --- throws follow the seats ---

  const [layoutKey, setLayoutKey] = useState('');

  if (!round) return null;

  return (
    <main
      ref={rootRef}
      className="phone-simple"
      data-testid="simple-screen"
      data-phone-shell=""
      data-state={state}
      data-cards={cards ? 'open' : undefined}
      data-viewer={viewer}
      data-watching={watchers === 0 ? '0' : String(watchers).length}
      onFocus={(e) => {
        // Focus in a panel bubbles through React too.
        if (e.currentTarget.contains(e.target)) focused.current = e.target;
      }}
      onBlur={(e) => {
        // When only the window loses focus, the element keeps it.
        if (document.activeElement !== e.target) focused.current = null;
      }}
    >
      <div className="ps-backdrop" aria-hidden="true" />
      <div className="ps-box">
        <div className="ps-grid">
          <MemoHeader onOpenTicket={openTicket} />
          <MemoWatchingButton onOpen={openWatching} />
          <MemoMenu />
          <div ref={tableRef} className="ps-table">
            <ErrorBoundary
              fallback={
                <p className="ps-table-error">
                  Something went wrong showing the table. Reload the page to rejoin the game.
                </p>
              }
            >
              <MemoTable
                layoutState={`${state} ${cards ? 'cards' : ''} ${viewer}`}
                onOpenPlayer={openPlayer}
                onOpenPlayers={openPlayers}
                onLayoutKey={setLayoutKey}
              />
            </ErrorBoundary>
          </div>
          <div className="ps-status">
            <PhoneStatus hand={hand} round={round} cardsOpen={cards} />
          </div>
          <div className="ps-lower">
            {cards ? (
              <PhoneCards
                hand={hand}
                reopened={reopened}
                lowest={!round.canRunRound || state === 'discussion'}
                onSent={closeCards}
                onClose={closeCards}
              />
            ) : state === 'discussion' ? (
              <PhoneResults
                round={round}
                lowest={viewer === 'spectator'}
                ticketValue={ticketValue}
                onTicketValue={(value) => setTicketPick({ ticketId, value })}
              />
            ) : (
              <PhoneVotedLine
                hand={hand}
                round={round}
                lowest={!round.canRunRound}
                takeFocus={lineTakesFocus && state === 'voted'}
                onOpenCards={openCards}
              />
            )}
            <PhoneRoundButtons
              hand={hand}
              round={round}
              cardsOpen={cards}
              ticketValue={ticketValue}
              onOpenCards={openCards}
            />
          </div>
        </div>
      </div>
      <p className="sr-only" aria-live="polite" data-testid="simple-announcement">
        {announcement}
      </p>
      <ThrowAnnouncement />
      <div ref={pillRef} className="ps-pill-bar" aria-hidden="true" />

      {/* All stay mounted, so each can slide out. They draw outside this element. */}
      <MemoPlayerPanel
        playerId={panel?.kind === 'player' ? panel.playerId : null}
        onClose={closePanel}
        onAsk={ask}
        onCloseAutoFocus={onPanelClosed}
      />
      <MemoPlayersList
        team={panel?.kind === 'players' ? panel.team : null}
        onClose={closePanel}
        onPick={pickPlayer}
        onCloseAutoFocus={onPanelClosed}
      />
      <MemoWatchingList
        open={panel?.kind === 'watching'}
        onClose={closePanel}
        onPick={pickPlayer}
        onCloseAutoFocus={onPanelClosed}
      />
      <MemoTicketPanel open={panel?.kind === 'ticket'} onOpenChange={onTicketOpenChange} />
      <PlayerActionConfirm
        player={asked.player}
        question={asked.question}
        onClose={closeQuestion}
        onCloseAutoFocus={onPanelClosed}
      />
      {/* Last: it finds heroes, "+N" and the watching button among the elements before it. */}
      <MemoThrowLayer layoutKey={layoutKey} />
    </main>
  );
}
