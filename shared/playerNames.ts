/** Longest display name a player can have. */
export const MAX_PLAYER_NAME = 50;

/** 'name (n)', with the base cut so that the whole stays within MAX_PLAYER_NAME. */
export function numberedName(name: string, n: number): string {
  const suffix = ` (${n})`;
  return name.slice(0, MAX_PLAYER_NAME - suffix.length) + suffix;
}

/** True when `displayName` is what a second or later `requestedName` is called. */
export function isNumberedVersionOf(displayName: string, requestedName: string): boolean {
  const match = / \((\d+)\)$/.exec(displayName);
  if (!match) return false;
  const n = Number(match[1]);
  return n >= 2 && numberedName(requestedName, n) === displayName;
}
