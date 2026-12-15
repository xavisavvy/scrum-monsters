import type { LobbySpellSnapshotEntry } from '@shared/lobbySpells';

/**
 * Holds the server's `lobby:spell_snapshot` until the Lobby can apply it (S4).
 *
 * The server sends the snapshot in the same tick as `system:full_state`. On a
 * reload the Lobby component only mounts after that full state renders, so a
 * listener registered inside Lobby misses the snapshot. The socket-level
 * handler delivers into this buffer instead; the Lobby subscribes on mount and
 * receives a snapshot that arrived first, with its ages advanced by the wait.
 */

type SnapshotListener = (entries: LobbySpellSnapshotEntry[]) => void;

/** A snapshot nobody picked up within this window is stale (e.g. the player left the lobby). */
export const PENDING_SNAPSHOT_TTL_MS = 10_000;

let pending: { entries: LobbySpellSnapshotEntry[]; receivedAt: number } | null = null;
let listener: SnapshotListener | null = null;

export function deliverSpellSnapshot(entries: LobbySpellSnapshotEntry[], now: number = Date.now()): void {
  if (listener) {
    pending = null;
    listener(entries);
    return;
  }
  pending = { entries, receivedAt: now };
}

export function subscribeSpellSnapshot(fn: SnapshotListener, now: number = Date.now()): () => void {
  listener = fn;
  if (pending) {
    const waited = now - pending.receivedAt;
    const { entries } = pending;
    pending = null;
    if (waited <= PENDING_SNAPSHOT_TTL_MS) {
      fn(entries.map((entry) => ({ ...entry, ageMs: entry.ageMs + waited })));
    }
  }
  return () => {
    if (listener === fn) listener = null;
  };
}

/** Test hook. */
export function resetSpellSnapshotBufferForTests(): void {
  pending = null;
  listener = null;
}
