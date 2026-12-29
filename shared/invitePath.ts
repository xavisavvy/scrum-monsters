/**
 * The path to share for a lobby. A recurring room's id is its name, not a
 * 6-character code, so it is shared as its room link, which also works next time.
 */
export function invitePath(lobbyId: string): string {
  return /^[A-Z0-9]{6}$/i.test(lobbyId) ? `/join/${lobbyId}` : `/room/${lobbyId.toLowerCase()}`;
}
