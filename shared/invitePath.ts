import type { Lobby } from './gameEvents';

/**
 * The path to share for a lobby. A recurring room is shared by its room link,
 * which also works next time. Its id can look like a 6-character code ("sprint").
 */
export function invitePath(lobby: Pick<Lobby, 'id' | 'isRecurringRoom'>): string {
  return lobby.isRecurringRoom ? `/room/${lobby.id.toLowerCase()}` : `/join/${lobby.id}`;
}
