import { afterEach, describe, it, expect, beforeEach, vi } from 'vitest';
import { MISSED_EVENTS_RETRY_MS, useEventSync } from './useEventSync';

describe('useEventSync', () => {
  beforeEach(() => {
    // Reset store state before each test
    useEventSync.getState().reset();
  });

  describe('Sequential event processing', () => {
    it('processes first event and updates lastSeq to 1', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { handleEvent, lastSeq: initialSeq } = useEventSync.getState();

      expect(initialSeq).toBe(0);

      const processed = handleEvent('test:event', { seq: 1, data: 'test' }, mockSocket);

      expect(processed).toBe(true);
      expect(useEventSync.getState().lastSeq).toBe(1);
    });

    it('processes consecutive events in order', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { handleEvent } = useEventSync.getState();

      const result1 = handleEvent('test:event1', { seq: 1 }, mockSocket);
      const result2 = handleEvent('test:event2', { seq: 2 }, mockSocket);
      const result3 = handleEvent('test:event3', { seq: 3 }, mockSocket);

      expect(result1).toBe(true);
      expect(result2).toBe(true);
      expect(result3).toBe(true);
      expect(useEventSync.getState().lastSeq).toBe(3);
    });

    it('updates lastSeq correctly after each event', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { handleEvent } = useEventSync.getState();

      handleEvent('test:event', { seq: 1 }, mockSocket);
      expect(useEventSync.getState().lastSeq).toBe(1);

      handleEvent('test:event', { seq: 2 }, mockSocket);
      expect(useEventSync.getState().lastSeq).toBe(2);

      handleEvent('test:event', { seq: 3 }, mockSocket);
      expect(useEventSync.getState().lastSeq).toBe(3);
    });
  });

  describe('A resend that never arrives', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    const gap = (socket: any) => useEventSync.getState().handleEvent('test:event', { seq: 5 }, socket);
    const replay = (...seqs: number[]) =>
      useEventSync.getState().handleMissedEventsReplay(seqs.map((seq) => ({ event: 'test:event', data: { seq } })));

    it('is asked for again until it does', () => {
      const socket = { emit: vi.fn() } as any;
      gap(socket);
      vi.advanceTimersByTime(MISSED_EVENTS_RETRY_MS * 2);
      expect(socket.emit.mock.calls).toEqual(Array(3).fill(['request_missed_events', { lastSeq: 0 }]));
      replay(1, 2, 3, 4);
      expect(useEventSync.getState().lastSeq).toBe(5);
      vi.advanceTimersByTime(MISSED_EVENTS_RETRY_MS * 5);
      expect(socket.emit).toHaveBeenCalledTimes(3);
    });

    it('is not asked for again after an answer, a full refresh or a reset', () => {
      for (const end of [
        () => replay(1, 2, 3, 4),
        () => useEventSync.getState().handleFullStateRefresh({} as any, 9),
        () => useEventSync.getState().reset(),
      ]) {
        useEventSync.getState().reset();
        const socket = { emit: vi.fn() } as any;
        gap(socket);
        end();
        vi.advanceTimersByTime(MISSED_EVENTS_RETRY_MS * 5);
        expect(socket.emit).toHaveBeenCalledTimes(1);
      }
    });

    it('waits while the connection is down', () => {
      const socket = { emit: vi.fn(), connected: true } as any;
      gap(socket);
      socket.connected = false;
      vi.advanceTimersByTime(MISSED_EVENTS_RETRY_MS * 3);
      expect(socket.emit).toHaveBeenCalledTimes(1);
      socket.connected = true;
      vi.advanceTimersByTime(MISSED_EVENTS_RETRY_MS);
      expect(socket.emit).toHaveBeenCalledTimes(2);
    });
  });

  describe('Gap detection and automatic recovery', () => {
    it('returns false when gap detected', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { handleEvent } = useEventSync.getState();

      // Process seq 1
      handleEvent('test:event', { seq: 1 }, mockSocket);

      // Gap: jump to seq 5
      const processed = handleEvent('test:event', { seq: 5 }, mockSocket);

      expect(processed).toBe(false);
    });

    it('stores gap event in pendingEvents', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { handleEvent } = useEventSync.getState();

      handleEvent('test:event', { seq: 1 }, mockSocket);
      handleEvent('test:event', { seq: 5, data: 'gap-event' }, mockSocket);

      const pending = useEventSync.getState().pendingEvents;
      expect(pending.size).toBe(1);
      expect(pending.get(5)).toEqual({ event: 'test:event', data: { data: 'gap-event' } });
    });

    it('automatically calls requestMissedEvents when gap detected', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { handleEvent } = useEventSync.getState();

      handleEvent('test:event', { seq: 1 }, mockSocket);
      handleEvent('test:event', { seq: 5 }, mockSocket);

      expect(mockSocket.emit).toHaveBeenCalledWith('request_missed_events', { lastSeq: 1 });
    });

    it('sets isRecovering to true after gap detection', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { handleEvent } = useEventSync.getState();

      handleEvent('test:event', { seq: 1 }, mockSocket);
      handleEvent('test:event', { seq: 5 }, mockSocket);

      expect(useEventSync.getState().isRecovering).toBe(true);
    });

    it('does NOT call requestMissedEvents again while recovering', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { handleEvent } = useEventSync.getState();

      // First gap
      handleEvent('test:event', { seq: 1 }, mockSocket);
      handleEvent('test:event', { seq: 5 }, mockSocket);

      expect(mockSocket.emit).toHaveBeenCalledTimes(1);

      // Second gap while recovering
      handleEvent('test:event', { seq: 10 }, mockSocket);

      // Should still be only 1 call
      expect(mockSocket.emit).toHaveBeenCalledTimes(1);
    });
  });

  describe('Pending event queue', () => {
    it('queues out-of-order events', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { handleEvent } = useEventSync.getState();

      handleEvent('test:event', { seq: 1 }, mockSocket);
      handleEvent('test:event', { seq: 5 }, mockSocket);
      handleEvent('test:event', { seq: 3 }, mockSocket);
      handleEvent('test:event', { seq: 4 }, mockSocket);

      const pending = useEventSync.getState().pendingEvents;
      expect(pending.size).toBe(3); // 3, 4, 5 are pending (waiting for 2)
    });

    it('processes queued events when gap is filled', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { handleEvent } = useEventSync.getState();

      // Setup: seq 1, then gap to 3, 4, 5
      handleEvent('test:event', { seq: 1 }, mockSocket);
      handleEvent('test:event', { seq: 3 }, mockSocket);
      handleEvent('test:event', { seq: 4 }, mockSocket);
      handleEvent('test:event', { seq: 5 }, mockSocket);

      expect(useEventSync.getState().lastSeq).toBe(1);
      expect(useEventSync.getState().pendingEvents.size).toBe(3);

      // Fill the gap with seq 2
      handleEvent('test:event', { seq: 2 }, mockSocket);

      // Should process 2, 3, 4, 5
      expect(useEventSync.getState().lastSeq).toBe(5);
      expect(useEventSync.getState().pendingEvents.size).toBe(0);
    });

    it('processes queue in sequence order', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { handleEvent } = useEventSync.getState();

      // Receive out of order: 1, 5, 3, 4, 2
      handleEvent('test:event', { seq: 1 }, mockSocket);
      handleEvent('test:event', { seq: 5 }, mockSocket);
      handleEvent('test:event', { seq: 3 }, mockSocket);
      handleEvent('test:event', { seq: 4 }, mockSocket);

      // Fill gap
      handleEvent('test:event', { seq: 2 }, mockSocket);

      // All should be processed in order (1, 2, 3, 4, 5)
      expect(useEventSync.getState().lastSeq).toBe(5);
    });
  });

  describe('Duplicate handling', () => {
    it('ignores event with seq <= lastSeq', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { handleEvent } = useEventSync.getState();

      handleEvent('test:event', { seq: 1 }, mockSocket);
      handleEvent('test:event', { seq: 2 }, mockSocket);
      handleEvent('test:event', { seq: 3 }, mockSocket);

      // Try to process duplicate seq 2
      const processed = handleEvent('test:event', { seq: 2 }, mockSocket);

      // Review WR-01: a stale event is not applied (it could roll back newer state)
      expect(processed).toBe(false);
      expect(useEventSync.getState().lastSeq).toBe(3); // lastSeq unchanged
      expect(mockSocket.emit).not.toHaveBeenCalled(); // and no recovery
    });

    it('classifies apply / buffered / duplicate (Review WR-01)', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { sequenceEvent } = useEventSync.getState();

      expect(sequenceEvent('test:event', { seq: 1 }, mockSocket)).toBe('apply');
      expect(sequenceEvent('test:event', { seq: 1 }, mockSocket)).toBe('duplicate');
      expect(sequenceEvent('test:event', { seq: 0 }, mockSocket)).toBe('duplicate');
      expect(mockSocket.emit).not.toHaveBeenCalled();
      expect(sequenceEvent('test:event', { seq: 3 }, mockSocket)).toBe('buffered');
      expect(mockSocket.emit).toHaveBeenCalledWith('request_missed_events', { lastSeq: 1 });
    });

    it('full_state resets lastSeq, so a lower seq after a lobby switch applies', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { sequenceEvent, handleFullStateRefresh } = useEventSync.getState();
      for (let s = 1; s <= 50; s++) sequenceEvent('test:event', { seq: s }, mockSocket);
      handleFullStateRefresh({} as any, 3);
      expect(sequenceEvent('test:event', { seq: 3 }, mockSocket)).toBe('duplicate');
      expect(sequenceEvent('test:event', { seq: 4 }, mockSocket)).toBe('apply');
    });
  });

  describe('Optimistic updates', () => {
    it('setOptimistic stores value', () => {
      const { setOptimistic } = useEventSync.getState();

      setOptimistic('vote', 5);

      const updated = useEventSync.getState().pendingOptimistic;
      expect(updated.get('vote')).toBe(5);
    });

    it('clearOptimistic removes value', () => {
      const { setOptimistic, clearOptimistic } = useEventSync.getState();

      setOptimistic('vote', 5);
      expect(useEventSync.getState().pendingOptimistic.get('vote')).toBe(5);

      clearOptimistic('vote');
      expect(useEventSync.getState().pendingOptimistic.has('vote')).toBe(false);
    });

    it('reconcile returns server value and clears optimistic', () => {
      const { setOptimistic, reconcile } = useEventSync.getState();

      setOptimistic('vote', 5);
      const serverValue = reconcile('vote', 8);

      expect(serverValue).toBe(8);
      expect(useEventSync.getState().pendingOptimistic.has('vote')).toBe(false);
    });
  });

  describe('Reset', () => {
    it('reset clears all state', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { handleEvent, setOptimistic, reset } = useEventSync.getState();

      // Setup some state
      handleEvent('test:event', { seq: 1 }, mockSocket);
      handleEvent('test:event', { seq: 5 }, mockSocket); // Create gap
      setOptimistic('vote', 5);

      // Verify state exists
      expect(useEventSync.getState().lastSeq).toBe(1);
      expect(useEventSync.getState().pendingEvents.size).toBeGreaterThan(0);
      expect(useEventSync.getState().isRecovering).toBe(true);
      expect(useEventSync.getState().pendingOptimistic.size).toBeGreaterThan(0);

      // Reset
      reset();

      // Verify all cleared
      const state = useEventSync.getState();
      expect(state.lastSeq).toBe(0);
      expect(state.pendingEvents.size).toBe(0);
      expect(state.isRecovering).toBe(false);
      expect(state.pendingOptimistic.size).toBe(0);
    });

    it('lastSeq returns to 0 after reset', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { handleEvent, reset } = useEventSync.getState();

      handleEvent('test:event', { seq: 1 }, mockSocket);
      handleEvent('test:event', { seq: 2 }, mockSocket);

      reset();

      expect(useEventSync.getState().lastSeq).toBe(0);
    });

    it('pendingEvents is empty after reset', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { handleEvent, reset } = useEventSync.getState();

      handleEvent('test:event', { seq: 1 }, mockSocket);
      handleEvent('test:event', { seq: 5 }, mockSocket);

      reset();

      expect(useEventSync.getState().pendingEvents.size).toBe(0);
    });
  });

  describe('Missed events replay', () => {
    it('processes missed events and updates lastSeq', () => {
      const { handleMissedEventsReplay } = useEventSync.getState();

      const missedEvents = [
        { event: 'test:event1', data: { seq: 1, value: 'a' } },
        { event: 'test:event2', data: { seq: 2, value: 'b' } },
        { event: 'test:event3', data: { seq: 3, value: 'c' } }
      ];

      handleMissedEventsReplay(missedEvents);

      expect(useEventSync.getState().lastSeq).toBe(3);
    });

    it('sets isRecovering to false after replay', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { handleEvent, handleMissedEventsReplay } = useEventSync.getState();

      // Create gap to trigger recovery
      handleEvent('test:event', { seq: 1 }, mockSocket);
      handleEvent('test:event', { seq: 5 }, mockSocket);

      expect(useEventSync.getState().isRecovering).toBe(true);

      // Replay missed events
      handleMissedEventsReplay([
        { event: 'test:event', data: { seq: 2 } },
        { event: 'test:event', data: { seq: 3 } },
        { event: 'test:event', data: { seq: 4 } }
      ]);

      expect(useEventSync.getState().isRecovering).toBe(false);
    });
  });

  describe('Full state refresh', () => {
    it('resets lastSeq to provided sequence', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { handleEvent, handleFullStateRefresh } = useEventSync.getState();

      handleEvent('test:event', { seq: 1 }, mockSocket);
      handleEvent('test:event', { seq: 2 }, mockSocket);

      handleFullStateRefresh({} as never, 10);

      expect(useEventSync.getState().lastSeq).toBe(10);
    });

    it('clears pendingEvents', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { handleEvent, handleFullStateRefresh } = useEventSync.getState();

      handleEvent('test:event', { seq: 1 }, mockSocket);
      handleEvent('test:event', { seq: 5 }, mockSocket); // Creates pending

      expect(useEventSync.getState().pendingEvents.size).toBeGreaterThan(0);

      handleFullStateRefresh({} as never, 10);

      expect(useEventSync.getState().pendingEvents.size).toBe(0);
    });

    it('sets isRecovering to false', () => {
      const mockSocket = { emit: vi.fn() } as any;
      const { handleEvent, handleFullStateRefresh } = useEventSync.getState();

      handleEvent('test:event', { seq: 1 }, mockSocket);
      handleEvent('test:event', { seq: 5 }, mockSocket); // Triggers recovery

      expect(useEventSync.getState().isRecovering).toBe(true);

      handleFullStateRefresh({} as never, 10);

      expect(useEventSync.getState().isRecovering).toBe(false);
    });
  });
});
