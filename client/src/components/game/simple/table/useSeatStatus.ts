import { useEffect, useRef, useState } from 'react';
import { useGameState } from '@/lib/stores/useGameState';

const OFFLINE_DIM_MS = 15_000;
const REVEAL_BOB_PAUSE_MS = 1200;

/** Who is offline, whose hero is dimmed, and whether the heroes stand still. */
export function useSeatStatus(revealed: boolean): {
  isOffline: (id: string) => boolean;
  /** Offline for 15 seconds or more. */
  isDimmed: (id: string) => boolean;
  bobPaused: boolean;
} {
  const offlineIds = useGameState((s) => s.currentLobby?.offlinePlayerIds);

  // D-24 UI: dim 15 s after a player first shows offline.
  const offlineSince = useRef(new Map<string, number>());
  const [dimTick, setDimTick] = useState(0);
  const offlineKey = (offlineIds ?? []).join(',');
  useEffect(() => {
    const map = offlineSince.current;
    const now = Date.now();
    const ids = new Set(offlineIds ?? []);
    for (const id of Array.from(map.keys())) if (!ids.has(id)) map.delete(id);
    let next = Infinity;
    for (const id of ids) {
      if (!map.has(id)) map.set(id, now);
      const remaining = (map.get(id) as number) + OFFLINE_DIM_MS - now;
      if (remaining > 0) next = Math.min(next, remaining);
    }
    if (next === Infinity) return;
    const t = setTimeout(() => setDimTick((n) => n + 1), next);
    return () => clearTimeout(t);
    // offlineKey stands in for offlineIds: the array is new on every update.
  }, [offlineKey, dimTick]);

  // Pause the seat bob briefly at the reveal and while the tab is hidden.
  const [revealPause, setRevealPause] = useState(false);
  useEffect(() => {
    if (!revealed) return;
    setRevealPause(true);
    const t = setTimeout(() => setRevealPause(false), REVEAL_BOB_PAUSE_MS);
    return () => clearTimeout(t);
  }, [revealed]);
  const [tabHidden, setTabHidden] = useState(
    typeof document !== 'undefined' && document.hidden,
  );
  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const isOffline = (id: string) => !!offlineIds?.includes(id);
  const isDimmed = (id: string) => {
    const since = offlineSince.current.get(id);
    return isOffline(id) && since !== undefined && Date.now() - since >= OFFLINE_DIM_MS;
  };

  return { isOffline, isDimmed, bobPaused: revealPause || tabHidden };
}
