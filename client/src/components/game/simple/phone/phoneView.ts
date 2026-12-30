import type { GamePhase } from '@shared/gameEvents';
import type { PhoneRoundState, PhoneViewer } from './types';

export interface PhoneView {
  state: PhoneRoundState;
  /** The vote cards are on screen. */
  cards: boolean;
  viewer: PhoneViewer;
}

/** What the phone's Simple screen shows (67-UI-SPEC "States"). */
export function phoneView({ phase, counting, playing, hasVoted, reopened, canRunRound }: {
  phase: GamePhase | undefined;
  /** The countdown to the reveal is running. */
  counting: boolean;
  /** A Developer or QA with a ticket open. */
  playing: boolean;
  hasVoted: boolean;
  /** The player asked for the cards again. */
  reopened: boolean;
  canRunRound: boolean;
}): PhoneView {
  const viewer: PhoneViewer = canRunRound ? 'host' : playing ? 'voter' : 'spectator';
  if (phase === 'discussion') return { state: 'discussion', cards: playing && reopened, viewer };
  if (counting || phase === 'reveal' || phase === 'scoring') {
    return { state: 'countdown', cards: false, viewer };
  }
  if (!playing) return { state: 'watching', cards: false, viewer };
  const cards = !hasVoted || reopened;
  return { state: cards ? 'voting' : 'voted', cards, viewer };
}
