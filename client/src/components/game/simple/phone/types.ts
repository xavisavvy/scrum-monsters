import type { SeatTeam } from '../table/tableGeometry';

export type PhoneRoundState = 'voting' | 'voted' | 'watching' | 'countdown' | 'discussion';

/** host = may run the round, voting or not; voter = has cards; spectator = neither. */
export type PhoneViewer = 'host' | 'voter' | 'spectator';

export type PhonePanel =
  | { kind: 'player'; playerId: string }
  | { kind: 'players'; team: SeatTeam }
  | { kind: 'watching' }
  | { kind: 'ticket' };
