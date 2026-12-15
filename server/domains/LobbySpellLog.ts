/**
 * LobbySpellLog - bounded per-lobby log of buff-relevant lobby emotes (Phase 55.1 S4).
 *
 * A rejoining socket gets this log as lobby:spell_snapshot so it ends up with the same
 * buffs as everyone else. Only emotes with a non-visual buff effect are kept. The log is
 * cleared when the lobby leaves the lobby phase and when it is destroyed (T-55.1-25-01).
 */
import type { ScopedEventBus } from '../events';
import { isBuffRelevantEmote, type LobbySpellSnapshotEntry } from '../../shared/lobbySpells';

export const LOBBY_SPELL_LOG_MAX = 100;
const MESSAGE_MAX_CHARS = 100;

export interface LobbySpellLogDeps {
  eventBus: ScopedEventBus;
  now?: () => number;
}

interface LogEntry {
  playerId: string;
  message: string;
  at: number;
}

export class LobbySpellLog {
  private readonly entries = new Map<string, LogEntry[]>();
  private readonly now: () => number;

  constructor(deps: LobbySpellLogDeps) {
    this.now = deps.now ?? Date.now;
    deps.eventBus.on('session:phase_changed', ({ lobbyId, newPhase }) => {
      if (newPhase !== 'lobby') this.clear(lobbyId);
    });
    deps.eventBus.on('session:lobby_destroyed', ({ lobbyId }) => this.clear(lobbyId));
    // A removed player's id is never reused, so their spells cannot be replayed to anyone.
    deps.eventBus.on('session:player_left', ({ lobbyId, playerId }) => this.dropPlayer(lobbyId, playerId));
  }

  /** Records a buff-relevant emote. Returns false when the message is not buff-relevant. */
  record(lobbyId: string, playerId: string, message: string): boolean {
    const trimmed = message.trim().slice(0, MESSAGE_MAX_CHARS);
    if (!isBuffRelevantEmote(trimmed)) return false;
    const list = this.entries.get(lobbyId) ?? [];
    list.push({ playerId, message: trimmed, at: this.now() });
    while (list.length > LOBBY_SPELL_LOG_MAX) list.shift();
    this.entries.set(lobbyId, list);
    return true;
  }

  /** Entries oldest first, with age relative to now. Reads the caller's lobby only. */
  snapshot(lobbyId: string): LobbySpellSnapshotEntry[] {
    const now = this.now();
    return (this.entries.get(lobbyId) ?? []).map((e) => ({
      playerId: e.playerId,
      message: e.message,
      ageMs: Math.max(0, now - e.at),
    }));
  }

  clear(lobbyId: string): void {
    this.entries.delete(lobbyId);
  }

  private dropPlayer(lobbyId: string, playerId: string): void {
    const list = this.entries.get(lobbyId);
    if (!list) return;
    const kept = list.filter((e) => e.playerId !== playerId);
    if (kept.length === 0) this.entries.delete(lobbyId);
    else this.entries.set(lobbyId, kept);
  }
}
