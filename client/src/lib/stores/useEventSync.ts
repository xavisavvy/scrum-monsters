import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { Socket } from 'socket.io-client';
import type { Lobby, ServerToClientEvents, ClientToServerEvents } from '@shared/gameEvents';

// Phase 45-05: typed socket so emit() calls type-check against ClientToServerEvents.
type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** A wire payload from any server event — narrowed by the receiving handler. */
type WirePayload = Record<string, unknown> & { seq: number };

/**
 * What the sequence gate decided for one event:
 * - 'apply': next in order (lastSeq advanced) — apply it now;
 * - 'buffered': behind a gap — held for the drain, recovery requested;
 * - 'duplicate': seq <= lastSeq — already applied or superseded by a full_state
 *   snapshot; applying it again could roll back newer state.
 */
export type SeqResult = 'apply' | 'buffered' | 'duplicate';

/**
 * A buffered event. `delivered` marks one whose listeners already ran live but
 * that none of them sequenced (plain socket.on, or no listener at all): the
 * drain steps over it without re-applying it.
 */
interface PendingEvent {
  event: string;
  data: Record<string, unknown>;
  delivered?: boolean;
}

interface EventSyncState {
  lastSeq: number;
  pendingEvents: Map<number, PendingEvent>;
  isRecovering: boolean;
  pendingOptimistic: Map<string, unknown>;
  /**
   * Bridge to re-apply a recovered event by invoking its registered socket
   * handler. Registered by setupEventHandlers; null in isolation (unit tests),
   * where recovery falls back to advancing lastSeq without re-applying.
   */
  replayDispatch: ((event: string, data: Record<string, unknown>) => void) | null;
  /** Reentrancy guard so re-dispatch during a queue drain can't recurse. */
  isDraining: boolean;

  // Event processing and recovery
  /** Run an event through the sequence gate. See SeqResult. */
  sequenceEvent: (event: string, data: WirePayload, socket: TypedSocket) => SeqResult;
  /** True only when the event should be applied now (sequenceEvent === 'apply'). */
  handleEvent: (event: string, data: WirePayload, socket: TypedSocket) => boolean;
  /**
   * Call after every listener of a sequenced event has run. If none of them
   * sequenced it (handleEvent), consume its seq here so it can't leave a gap
   * that stalls every later event.
   */
  noteDelivered: (event: string, data: unknown, socket: TypedSocket) => void;
  processEventQueue: () => void;
  requestMissedEvents: (socket: TypedSocket, lastSeq: number) => void;
  handleMissedEventsReplay: (events: Array<{ event: string; data: { seq?: number } & Record<string, unknown> }>) => void;
  handleFullStateRefresh: (lobby: Lobby, seq: number) => void;
  setReplayDispatch: (fn: ((event: string, data: Record<string, unknown>) => void) | null) => void;

  // Optimistic updates
  setOptimistic: <T>(key: string, value: T) => void;
  clearOptimistic: (key: string) => void;
  reconcile: <T>(key: string, serverValue: T) => T;

  // Reset
  reset: () => void;
}

/** How long to wait for the events asked for before asking again. */
export const MISSED_EVENTS_RETRY_MS = 3000;

let retryTimer: ReturnType<typeof setTimeout> | undefined;

export const useEventSync = create<EventSyncState>()(
  subscribeWithSelector((set, get) => ({
    lastSeq: 0,
    pendingEvents: new Map(),
    isRecovering: false,
    pendingOptimistic: new Map(),
    replayDispatch: null,
    isDraining: false,

    sequenceEvent: (event: string, data: WirePayload, socket: TypedSocket): SeqResult => {
      const { lastSeq, pendingEvents } = get();
      const { seq, ...payload } = data;

      // Duplicate or old event: no recovery needed, and not applied (Review WR-01).
      if (seq <= lastSeq) {
        return 'duplicate';
      }

      // Gap detected - store and trigger recovery
      if (seq > lastSeq + 1) {
        // Store out-of-order event
        const newPendingEvents = new Map(pendingEvents);
        newPendingEvents.set(seq, { event, data: payload });
        set({ pendingEvents: newPendingEvents });

        // Trigger recovery internally
        get().requestMissedEvents(socket, lastSeq);

        return 'buffered'; // Event not processed yet
      }

      // Expected sequence - process immediately
      set({ lastSeq: seq });

      // Check if we can now process any queued events
      get().processEventQueue();

      return 'apply';
    },

    handleEvent: (event: string, data: WirePayload, socket: TypedSocket): boolean => {
      return get().sequenceEvent(event, data, socket) === 'apply';
    },

    noteDelivered: (event: string, data: unknown, socket: TypedSocket) => {
      const seq = (data as { seq?: unknown } | null | undefined)?.seq;
      if (typeof seq !== 'number') return;
      const { lastSeq, pendingEvents } = get();

      // A sequence-aware listener applied it, or buffered it behind a gap.
      if (seq <= lastSeq || pendingEvents.has(seq)) return;

      if (seq === lastSeq + 1) {
        set({ lastSeq: seq });
        get().processEventQueue();
        return;
      }

      // Arrived behind a gap and no listener buffered it: hold its place so
      // the drain can step over it once the gap fills, without re-applying.
      const payload: Record<string, unknown> = { ...(data as Record<string, unknown>) };
      delete payload.seq;
      const newPendingEvents = new Map(pendingEvents);
      newPendingEvents.set(seq, { event, data: payload, delivered: true });
      set({ pendingEvents: newPendingEvents });
      get().requestMissedEvents(socket, lastSeq);
    },

    processEventQueue: () => {
      const { replayDispatch, isDraining } = get();

      // No dispatcher wired (isolation / unit tests): preserve legacy behavior —
      // advance lastSeq across the contiguous run without re-applying.
      if (!replayDispatch) {
        const { lastSeq, pendingEvents } = get();
        const newPendingEvents = new Map(pendingEvents);
        let currentSeq = lastSeq;
        while (newPendingEvents.has(currentSeq + 1)) {
          newPendingEvents.delete(currentSeq + 1);
          currentSeq++;
        }
        set({ lastSeq: currentSeq, pendingEvents: newPendingEvents });
        return;
      }

      // Re-dispatch below re-enters handleEvent -> processEventQueue; guard it.
      if (isDraining) return;
      set({ isDraining: true });
      try {
        // Drain the contiguous run, re-applying each event through its handler
        // so buffered state mutations (votes, phase, hp, ...) actually land —
        // previously the payload was dropped and only lastSeq advanced.
        while (true) {
          const { lastSeq, pendingEvents } = get();
          const entry = pendingEvents.get(lastSeq + 1);
          if (!entry) break;

          const seq = lastSeq + 1;
          // Remove BEFORE re-dispatch so the handler's handleEvent sees this as
          // the next in-order event (seq === lastSeq + 1), advances, and applies.
          const newPendingEvents = new Map(pendingEvents);
          newPendingEvents.delete(seq);
          set({ pendingEvents: newPendingEvents });

          // Already applied live by listeners that don't sequence it: just step over.
          if (!entry.delivered) {
            // Re-attach the seq stripped at buffer time (storage contract).
            replayDispatch(entry.event, { ...entry.data, seq });
          }
          // No listener sequenced it: consume its seq, or the drain stops here.
          if (get().lastSeq < seq) set({ lastSeq: seq });
        }
      } finally {
        set({ isDraining: false });
      }
    },

    requestMissedEvents: (socket: TypedSocket, lastSeq: number) => {
      const { isRecovering } = get();

      // Skip if already recovering
      if (isRecovering) {
        return;
      }

      set({ isRecovering: true });
      socket.emit('request_missed_events', { lastSeq });

      // Until the answer is here every later event waits, so a lost one would
      // freeze the page. Whatever ends the recovery clears isRecovering.
      const askAgain = () => {
        if (!get().isRecovering) return;
        // While the connection is down, socket.io would queue every request.
        if (socket.connected !== false) {
          socket.emit('request_missed_events', { lastSeq: get().lastSeq });
        }
        retryTimer = setTimeout(askAgain, MISSED_EVENTS_RETRY_MS);
      };
      clearTimeout(retryTimer);
      retryTimer = setTimeout(askAgain, MISSED_EVENTS_RETRY_MS);
    },

    handleMissedEventsReplay: (events) => {
      const { replayDispatch } = get();

      // Apply server-supplied missed events in seq order. With a dispatcher
      // wired, each in-order event is re-applied through its handler; without
      // one (unit tests), they buffer and the legacy drain below advances seq.
      const ordered = [...events].sort(
        (a, b) => (a.data.seq ?? 0) - (b.data.seq ?? 0)
      );

      for (const evt of ordered) {
        const seq = evt.data.seq;
        if (seq === undefined) continue;

        const { lastSeq } = get();
        if (seq <= lastSeq) continue; // already applied

        if (seq === lastSeq + 1 && replayDispatch) {
          const held = get().pendingEvents.get(seq);
          if (held) {
            const newPendingEvents = new Map(get().pendingEvents);
            newPendingEvents.delete(seq);
            set({ pendingEvents: newPendingEvents });
          }
          // In order: re-apply (the wire payload already carries its seq),
          // unless its listeners already ran live.
          if (!held?.delivered) {
            replayDispatch(evt.event, evt.data);
          }
          // No listener sequenced it: consume its seq so later events can apply.
          if (get().lastSeq < seq) set({ lastSeq: seq });
        } else if (get().pendingEvents.get(seq)?.delivered) {
          // Keep the delivered placeholder: its listeners already ran live.
          continue;
        } else {
          // Still gapped (or no dispatcher): buffer for the drain below. Strip
          // seq to match the storage contract used by handleEvent.
          const payload: Record<string, unknown> = { ...evt.data };
          delete payload.seq;
          const newPendingEvents = new Map(get().pendingEvents);
          newPendingEvents.set(seq, { event: evt.event, data: payload });
          set({ pendingEvents: newPendingEvents });
        }
      }

      // Recovery complete
      set({ isRecovering: false });

      // Drain anything now contiguous (re-applies with a dispatcher; legacy
      // seq-advance without one).
      get().processEventQueue();
    },

    handleFullStateRefresh: (lobby, seq: number) => {
      void lobby;
      set({
        lastSeq: seq,
        pendingEvents: new Map(),
        isRecovering: false
      });
    },

    setReplayDispatch: (fn) => {
      set({ replayDispatch: fn });
    },

    setOptimistic: <T>(key: string, value: T) => {
      const { pendingOptimistic } = get();
      const newOptimistic = new Map(pendingOptimistic);
      newOptimistic.set(key, value);
      set({ pendingOptimistic: newOptimistic });
    },

    clearOptimistic: (key: string) => {
      const { pendingOptimistic } = get();
      const newOptimistic = new Map(pendingOptimistic);
      newOptimistic.delete(key);
      set({ pendingOptimistic: newOptimistic });
    },

    reconcile: <T>(key: string, serverValue: T): T => {
      const { pendingOptimistic } = get();

      // Get optimistic value
      const optimisticValue = pendingOptimistic.get(key);

      // Clear optimistic state
      get().clearOptimistic(key);

      // Return server value (could add merge logic here if needed)
      if (optimisticValue !== undefined && optimisticValue !== serverValue) {
        if (import.meta.env.DEV && localStorage.getItem('debug')) {
          console.warn(`[EventSync] Reconciling ${key}: optimistic=${optimisticValue}, server=${serverValue}`);
        }
      }

      return serverValue;
    },

    reset: () => {
      // Note: replayDispatch is intentionally NOT cleared here — it is tied to
      // the socket lifecycle (set in setupEventHandlers, cleared in teardown),
      // so a mid-session reset must not degrade recovery to seq-advance-only.
      set({
        lastSeq: 0,
        pendingEvents: new Map(),
        pendingOptimistic: new Map(),
        isRecovering: false,
        isDraining: false
      });
    }
  }))
);
