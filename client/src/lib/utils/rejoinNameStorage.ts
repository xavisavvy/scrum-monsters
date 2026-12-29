/**
 * The name a removed player had in the game, kept for their next join to that
 * lobby. The join forms keep the name as typed ("Sam"), but the game may have
 * called them "Sam (2)"; the server gives the hero and team back by name, so
 * joining as "Sam" could hand them the other Sam's.
 */

import { isNumberedVersionOf } from '@shared/playerNames';

const REJOIN_NAME_KEY = 'scrum-monsters-rejoin-name';

interface RejoinName {
  lobbyId: string;
  name: string;
}

function read(): RejoinName | null {
  try {
    const raw = localStorage.getItem(REJOIN_NAME_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RejoinName> | null;
    if (typeof parsed?.lobbyId !== 'string' || typeof parsed.name !== 'string') return null;
    return { lobbyId: parsed.lobbyId, name: parsed.name };
  } catch {
    return null;
  }
}

export function rememberRejoinName(lobbyId: string, name: string): void {
  try {
    localStorage.setItem(REJOIN_NAME_KEY, JSON.stringify({ lobbyId, name }));
  } catch (error) {
    console.warn('Failed to save the name for rejoining:', error);
  }
}

export function clearRejoinName(): void {
  try {
    localStorage.removeItem(REJOIN_NAME_KEY);
  } catch (error) {
    console.warn('Failed to clear the name for rejoining:', error);
  }
}

/** The name to send with join_lobby: the remembered one when it is this player's. */
export function nameForJoin(lobbyId: string, typedName: string): string {
  const remembered = read();
  if (!remembered || remembered.lobbyId.toUpperCase() !== lobbyId.toUpperCase()) return typedName;
  const { name } = remembered;
  return typedName === name || isNumberedVersionOf(name, typedName) ? name : typedName;
}
