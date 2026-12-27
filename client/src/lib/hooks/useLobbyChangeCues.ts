import { useEffect, useRef, useState } from 'react';
import type { LobbyTabId } from '@/components/game/phone/PhoneLobby';
import type { JiraTicket, Player } from '@/lib/gameTypes';

interface LobbyChangeCuesInput {
  /** The open tab. It never has a dot. */
  tab: LobbyTabId;
  players: readonly Player[] | undefined;
  tickets: readonly JiraTicket[] | undefined;
  /** Goes up by one for each emote or spell of another player. */
  tavernSignal: number;
  /** The viewer, whose own joining, team and ready state set no dot. */
  selfId: string | undefined;
  /** Tickets the viewer added or removed. */
  ownTicketIds?: ReadonlySet<string>;
  /** Changes when the lobby arrives whole again (a reconnect): that is no news. */
  resetKey?: number;
}

interface Seen {
  party: Map<string, string>;
  tickets: Set<string>;
  tavernSignal: number;
  resetKey: number | undefined;
}

/** True when an entry was added, removed or changed. */
function differs<T>(before: Map<string, T>, after: Map<string, T>): boolean {
  if (before.size !== after.size) return true;
  return [...after].some(([key, value]) => before.get(key) !== value);
}

/**
 * Which lobby tabs have changes the viewer has not seen (66 UI-SPEC "Change
 * cues"). Invite never has one, and no tab is ever opened for the viewer.
 */
export function useLobbyChangeCues({
  tab,
  players,
  tickets,
  tavernSignal,
  selfId,
  ownTicketIds,
  resetKey,
}: LobbyChangeCuesInput): ReadonlySet<LobbyTabId> {
  const [dots, setDots] = useState<ReadonlySet<LobbyTabId>>(() => new Set<LobbyTabId>());
  const seen = useRef<Seen | null>(null);

  useEffect(() => {
    // Until the lobby has arrived there is nothing to compare with.
    if (!players) return;
    const now: Seen = {
      party: new Map(players.filter((p) => p.id !== selfId).map((p) => [p.id, `${p.team}:${!!p.isReady}`])),
      tickets: new Set((tickets ?? []).map((t) => t.id)),
      tavernSignal,
      resetKey,
    };
    const before = seen.current;
    seen.current = now;

    const news: LobbyTabId[] = [];
    if (before && before.resetKey === resetKey) {
      if (differs(before.party, now.party)) news.push('party');
      const changed = [
        ...[...now.tickets].filter((id) => !before.tickets.has(id)),
        ...[...before.tickets].filter((id) => !now.tickets.has(id)),
      ];
      if (changed.some((id) => !ownTicketIds?.has(id))) news.push('tickets');
      if (tavernSignal > before.tavernSignal) news.push('tavern');
    }
    setDots((prev) => {
      const next = new Set([...prev, ...news].filter((id) => id !== tab));
      const same = next.size === prev.size && [...next].every((id) => prev.has(id));
      return same ? prev : next;
    });
  }, [tab, players, tickets, tavernSignal, selfId, ownTicketIds, resetKey]);

  return dots;
}
