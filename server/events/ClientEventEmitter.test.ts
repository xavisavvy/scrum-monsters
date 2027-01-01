/**
 * ClientEventEmitter Tests
 *
 * Tests for the bridge between internal domain events and Socket.IO client events.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ClientEventEmitter, redactLobbyForWire, redactPlayerForWire } from './ClientEventEmitter';
import { ScopedEventBus } from './ScopedEventBus';
import { LobbyEventSequencer } from './LobbyEventSequencer';

describe('ClientEventEmitter', () => {
  let mockIo: any;
  let eventBus: ScopedEventBus;
  let sequencer: LobbyEventSequencer;
  let emitter: ClientEventEmitter;
  let emittedEvents: Array<{ room: string; event: string; data: any }>;

  beforeEach(() => {
    // Reset emitted events tracker
    emittedEvents = [];

    // Mock Socket.IO Server
    mockIo = {
      to: (room: string) => ({
        emit: (event: string, data: any) => {
          emittedEvents.push({ room, event, data });
        },
      }),
    };

    // Create real event infrastructure
    eventBus = new ScopedEventBus();
    sequencer = new LobbyEventSequencer();

    // Create ClientEventEmitter with mocked io
    emitter = new ClientEventEmitter({
      io: mockIo,
      eventBus,
      sequencer,
    });
  });

  // =============================================================================
  // Event Bridging
  // =============================================================================

  describe('Event bridging', () => {
    it('bridges session:player_joined to Socket.IO', () => {
      eventBus.emit('session:player_joined', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-1',
        playerName: 'Alice',
        team: 'developers',
      });

      expect(emittedEvents).toHaveLength(1);
      expect(emittedEvents[0]).toMatchObject({
        room: 'TEST-LOBBY',
        event: 'session:player_joined',
        data: {
          playerId: 'player-1',
          playerName: 'Alice',
          seq: 1,
        },
      });
      expect(emittedEvents[0].data.timestamp).toBeTypeOf('number');
    });

    it('bridges combat:boss_damaged to Socket.IO', () => {
      eventBus.emit('combat:boss_damaged', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-1',
        damage: 15,
        bossHealth: 85,
      });

      expect(emittedEvents).toHaveLength(1);
      expect(emittedEvents[0]).toMatchObject({
        room: 'TEST-LOBBY',
        event: 'combat:boss_damaged',
        data: {
          playerId: 'player-1',
          damage: 15,
          newHp: 85,
          seq: 1,
        },
      });
    });

    it('includes seq and timestamp in all events', () => {
      eventBus.emit('session:player_joined', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-1',
        playerName: 'Alice',
          team: 'developers',
      });

      const data = emittedEvents[0].data;
      expect(data.seq).toBe(1);
      expect(data.timestamp).toBeTypeOf('number');
      expect(data.timestamp).toBeGreaterThan(Date.now() - 1000);
    });

    // Phase 45-01 C5 regression: bridge previously hardcoded newHp: 50,
    // dropping the actual revived HP from CombatManager (which uses
    // floor(maxHp * 0.5) — only matches 50 for classes with maxHp=100).
    it('bridges combat:player_revived with the server-computed newHp (not a literal 50)', () => {
      eventBus.emit('combat:player_revived', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'downed-player',
        reviverId: 'reviver-player',
        newHp: 25, // simulates maxHp=50 class
      });

      expect(emittedEvents).toHaveLength(1);
      expect(emittedEvents[0]).toMatchObject({
        room: 'TEST-LOBBY',
        event: 'combat:player_revived',
        data: {
          playerId: 'downed-player',
          reviverId: 'reviver-player',
          newHp: 25,
        },
      });
    });

    it('forwards a different revive HP for a different maxHp class', () => {
      eventBus.emit('combat:player_revived', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'tank',
        reviverId: 'cleric',
        newHp: 100, // simulates maxHp=200 class
      });

      expect(emittedEvents[0].data.newHp).toBe(100);
    });

    // Phase 45-04 — new event bridges
    it('bridges combat:revival_progress with throttle-friendly percent + remainingMs', () => {
      eventBus.emit('combat:revival_progress', {
        lobbyId: 'TEST-LOBBY',
        reviverId: 'cleric-1',
        targetId: 'warrior-1',
        percent: 60,
        remainingMs: 1000,
      });

      expect(emittedEvents).toHaveLength(1);
      expect(emittedEvents[0]).toMatchObject({
        room: 'TEST-LOBBY',
        event: 'combat:revival_progress',
        data: { reviverId: 'cleric-1', targetId: 'warrior-1', percent: 60, remainingMs: 1000 },
      });
    });

    it('bridges combat:player_healed mapping internal newHealth → wire newHp', () => {
      eventBus.emit('combat:player_healed', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'warrior-1',
        healerId: 'cleric-1',
        healAmount: 40,
        newHealth: 50,
      });

      expect(emittedEvents).toHaveLength(1);
      expect(emittedEvents[0]).toMatchObject({
        room: 'TEST-LOBBY',
        event: 'combat:player_healed',
        data: { playerId: 'warrior-1', healerId: 'cleric-1', healAmount: 40, newHp: 50 },
      });
    });

    it('bridges combat:shield_absorbed to the lobby with seq + timestamp, without lobbyId', () => {
      eventBus.emit('combat:shield_absorbed', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'paladin-1',
        absorbed: 20,
        shieldRemaining: 20,
      });

      expect(emittedEvents).toHaveLength(1);
      expect(emittedEvents[0]).toMatchObject({
        room: 'TEST-LOBBY',
        event: 'combat:shield_absorbed',
        data: { playerId: 'paladin-1', absorbed: 20, shieldRemaining: 20 },
      });
      expect(typeof emittedEvents[0].data.seq).toBe('number');
      expect(typeof emittedEvents[0].data.timestamp).toBe('number');
      expect(emittedEvents[0].data).not.toHaveProperty('lobbyId');
    });

    it('forwards isCrit on combat:boss_damaged (D-11)', () => {
      eventBus.emit('combat:boss_damaged', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'p1',
        damage: 40,
        bossHealth: 960,
        isCrit: true,
      } as any);

      expect(emittedEvents).toHaveLength(1);
      expect(emittedEvents[0].room).toBe('TEST-LOBBY');
      expect(emittedEvents[0].event).toBe('combat:boss_damaged');
      expect(emittedEvents[0].data).toMatchObject({
        playerId: 'p1',
        damage: 40,
        newHp: 960,
        isCrit: true,
      });
      expect(typeof emittedEvents[0].data.seq).toBe('number');
      expect(typeof emittedEvents[0].data.timestamp).toBe('number');
    });

    it('omits isCrit on non-crit combat:boss_damaged', () => {
      eventBus.emit('combat:boss_damaged', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'p1',
        damage: 40,
        bossHealth: 960,
      } as any);

      expect(emittedEvents).toHaveLength(1);
      expect(emittedEvents[0].data).not.toHaveProperty('isCrit');
    });

    it('bridges combat:player_dodged as { playerId } without lobbyId (D-12)', () => {
      eventBus.emit('combat:player_dodged', { lobbyId: 'TEST-LOBBY', playerId: 'p1' });

      expect(emittedEvents).toHaveLength(1);
      expect(emittedEvents[0]).toMatchObject({
        room: 'TEST-LOBBY',
        event: 'combat:player_dodged',
        data: { playerId: 'p1' },
      });
      expect(typeof emittedEvents[0].data.seq).toBe('number');
      expect(typeof emittedEvents[0].data.timestamp).toBe('number');
      expect(emittedEvents[0].data).not.toHaveProperty('lobbyId');
    });

    it('bridges combat:attack_missed as { playerId } without lobbyId (D-01)', () => {
      eventBus.emit('combat:attack_missed', { lobbyId: 'TEST-LOBBY', playerId: 'p1' });

      expect(emittedEvents).toHaveLength(1);
      expect(emittedEvents[0]).toMatchObject({
        room: 'TEST-LOBBY',
        event: 'combat:attack_missed',
        data: { playerId: 'p1' },
      });
      expect(emittedEvents[0].data).not.toHaveProperty('lobbyId');
    });

    it('carries the mechanic fields on a warning telegraph (D-23)', () => {
      eventBus.emit('combat:boss_telegraph', {
        lobbyId: 'TEST-LOBBY',
        message: 'warning',
        delayMs: 2000,
        kind: 'drain',
        targetIds: ['p1', 'p2'],
        effectPercent: 25,
        effectDurationMs: 6000,
      });

      expect(emittedEvents[0].data).toMatchObject({
        kind: 'drain',
        targetIds: ['p1', 'p2'],
        effectPercent: 25,
        effectDurationMs: 6000,
      });
    });

    it('adds no mechanic keys to an ordinary telegraph', () => {
      eventBus.emit('combat:boss_telegraph', {
        lobbyId: 'TEST-LOBBY',
        message: 'ordinary',
        delayMs: 1500,
      });

      expect(Object.keys(emittedEvents[0].data).sort()).toEqual(
        ['attackType', 'bossType', 'delayMs', 'message', 'seq', 'targetId', 'timestamp', 'visualEffect'],
      );
    });

    it('forwards missed on combo:triggered only when it is set', () => {
      const combo = {
        lobbyId: 'TEST-LOBBY',
        comboId: 'shield_wall',
        comboName: 'Shield Wall',
        triggeringPlayerId: 'p1',
        participantPlayerIds: ['p1', 'p2'],
        damage: 0,
        damageMultiplier: 1.3,
        visualEffect: 'shield_barrier',
      };
      eventBus.emit('combo:triggered', { ...combo, missed: true });
      eventBus.emit('combo:triggered', combo);

      expect(emittedEvents[0].data.missed).toBe(true);
      expect(emittedEvents[1].data).not.toHaveProperty('missed');
    });

    it('bridges boss combat:effect_applied without lobbyId (D-13)', () => {
      eventBus.emit('combat:effect_applied', {
        lobbyId: 'TEST-LOBBY',
        targetKind: 'boss',
        effectType: 'attack_slow',
        value: 40,
        durationMs: 8000,
        remainingMs: 8000,
      });

      expect(emittedEvents).toHaveLength(1);
      expect(emittedEvents[0]).toMatchObject({
        room: 'TEST-LOBBY',
        event: 'combat:effect_applied',
        data: { targetKind: 'boss', effectType: 'attack_slow', value: 40, durationMs: 8000, remainingMs: 8000 },
      });
      expect(emittedEvents[0].data).not.toHaveProperty('lobbyId');
      expect(typeof emittedEvents[0].data.seq).toBe('number');
    });

    it('bridges player combat:effect_applied carrying playerId', () => {
      eventBus.emit('combat:effect_applied', {
        lobbyId: 'TEST-LOBBY',
        targetKind: 'player',
        playerId: 'p1',
        effectType: 'dodge',
        value: 30,
        durationMs: 5000,
        remainingMs: 5000,
      });

      expect(emittedEvents).toHaveLength(1);
      expect(emittedEvents[0].data).toMatchObject({ targetKind: 'player', playerId: 'p1', effectType: 'dodge' });
      expect(emittedEvents[0].data).not.toHaveProperty('lobbyId');
    });

    it('bridges combat:effect_expired without lobbyId (D-14)', () => {
      eventBus.emit('combat:effect_expired', {
        lobbyId: 'TEST-LOBBY',
        targetKind: 'player',
        playerId: 'p1',
        effectType: 'dodge',
      });

      expect(emittedEvents).toHaveLength(1);
      expect(emittedEvents[0]).toMatchObject({
        room: 'TEST-LOBBY',
        event: 'combat:effect_expired',
        data: { targetKind: 'player', playerId: 'p1', effectType: 'dodge' },
      });
      expect(emittedEvents[0].data).not.toHaveProperty('lobbyId');
    });

    it('sequences and buffers the new effect events for missed-event replay', () => {
      eventBus.emit('combat:player_dodged', { lobbyId: 'TEST-LOBBY', playerId: 'p1' });
      eventBus.emit('combat:effect_expired', {
        lobbyId: 'TEST-LOBBY',
        targetKind: 'boss',
        effectType: 'attack_slow',
      });

      expect(emittedEvents[1].data.seq).toBe(emittedEvents[0].data.seq + 1);
      const missed = emitter.getMissedEvents('TEST-LOBBY', 0);
      expect((missed ?? []).map((e: any) => e.event)).toEqual(['combat:player_dodged', 'combat:effect_expired']);
    });
  });

  describe('sendFullState session summary resend', () => {
    const summaries = { 'p1': { totalVotes: 3, consensusCount: 2 } };
    function build(getSessionSummaries = vi.fn((_id: string) => summaries as Record<string, unknown>)) {
      const e = new ClientEventEmitter({
        io: mockIo,
        eventBus: new ScopedEventBus(),
        sequencer: new LobbyEventSequencer(),
        getSessionSummaries,
      });
      return { e, getSessionSummaries };
    }

    it.each(['victory', 'game_over'])('re-sends stats:session_summary on %s with the full_state seq', (gamePhase) => {
      const { e, getSessionSummaries } = build();
      e.sendFullState('TEST-LOBBY', { id: 'TEST-LOBBY', players: [], gamePhase } as any, 'socket-1');

      expect(emittedEvents.map((x) => [x.room, x.event])).toEqual([
        ['socket-1', 'system:full_state'],
        ['socket-1', 'stats:session_summary'],
      ]);
      expect(emittedEvents[1].data.summaries).toEqual(summaries);
      expect(emittedEvents[1].data.seq).toBe(emittedEvents[0].data.seq);
      expect(getSessionSummaries).toHaveBeenCalledWith('TEST-LOBBY');
    });

    it('does not send a summary outside the end phases', () => {
      const { e, getSessionSummaries } = build();
      e.sendFullState('TEST-LOBBY', { id: 'TEST-LOBBY', players: [], gamePhase: 'battle' } as any, 'socket-1');

      expect(emittedEvents.map((x) => x.event)).toEqual(['system:full_state']);
      expect(getSessionSummaries).not.toHaveBeenCalled();
    });

    it('does not send an empty summary', () => {
      const { e } = build(vi.fn(() => ({})));
      e.sendFullState('TEST-LOBBY', { id: 'TEST-LOBBY', players: [], gamePhase: 'victory' } as any, 'socket-1');

      expect(emittedEvents.map((x) => x.event)).toEqual(['system:full_state']);
    });
  });

  describe('throws are transient (Phase 58)', () => {
    const thrown = {
      lobbyId: 'TEST-LOBBY',
      throwId: 'abc',
      fromId: 'p1',
      targetId: 'p2',
      throwableId: 'pie' as const,
      outcome: 'hit' as const,
    };

    it('sends a hit to the lobby with exactly the wire fields', () => {
      eventBus.emit('simple:item_thrown', { ...thrown, extra: 'never' } as any);

      expect(emittedEvents.map((x) => [x.room, x.event])).toEqual([['TEST-LOBBY', 'simple:item_thrown']]);
      expect(Object.keys(emittedEvents[0].data)).toEqual([
        'throwId',
        'fromId',
        'targetId',
        'throwableId',
        'outcome',
      ]);
    });

    it('adds blockerClass to a blocked throw only', () => {
      eventBus.emit('simple:item_thrown', { ...thrown, outcome: 'blocked', blockerClass: 'bard' });

      expect(Object.keys(emittedEvents[0].data)).toEqual([
        'throwId',
        'fromId',
        'targetId',
        'throwableId',
        'outcome',
        'blockerClass',
      ]);
      expect(emittedEvents[0].data.blockerClass).toBe('bard');
    });

    it('takes no sequence number and is never buffered for replay', () => {
      eventBus.emit('combat:player_dodged', { lobbyId: 'TEST-LOBBY', playerId: 'p1' });
      const seq = sequencer.getCurrentSeq('TEST-LOBBY');
      const buffered = JSON.stringify(emitter.getMissedEvents('TEST-LOBBY', 0));

      eventBus.emit('simple:item_thrown', thrown);

      expect(sequencer.getCurrentSeq('TEST-LOBBY')).toBe(seq);
      expect(JSON.stringify(emitter.getMissedEvents('TEST-LOBBY', 0))).toBe(buffered);
    });
  });

  describe('throw title in the session summary (D-23)', () => {
    const summaries = { p1: { totalVotes: 3 } };
    const title = { names: ['Sam'], count: 14 };
    function build(getThrowTitle?: (lobbyId: string) => typeof title | undefined) {
      const bus = new ScopedEventBus();
      const e = new ClientEventEmitter({
        io: mockIo,
        eventBus: bus,
        sequencer: new LobbyEventSequencer(),
        getSessionSummaries: () => summaries,
        getThrowTitle,
      });
      return { e, bus };
    }
    const summaryOf = () => emittedEvents.find((x) => x.event === 'stats:session_summary')!.data;

    it('travels with the summary when the session completes', () => {
      const getThrowTitle = vi.fn(() => title);
      build(getThrowTitle).bus.emit('stats:session_complete', { lobbyId: 'TEST-LOBBY', summaries } as any);

      expect(summaryOf().throwTitle).toEqual(title);
      expect(getThrowTitle).toHaveBeenCalledWith('TEST-LOBBY');
    });

    it('has no throwTitle key at completion when nobody was hit', () => {
      build(() => undefined).bus.emit('stats:session_complete', { lobbyId: 'TEST-LOBBY', summaries } as any);

      expect(summaryOf()).not.toHaveProperty('throwTitle');
    });

    it.each(['victory', 'game_over'])('is re-sent on a reload of %s', (gamePhase) => {
      build(() => title).e.sendFullState('TEST-LOBBY', { id: 'TEST-LOBBY', players: [], gamePhase } as any, 's1');

      expect(summaryOf().throwTitle).toEqual(title);
    });

    it.each(['victory', 'game_over'])('has no throwTitle key on a reload of %s with no hits', (gamePhase) => {
      build(() => undefined).e.sendFullState('TEST-LOBBY', { id: 'TEST-LOBBY', players: [], gamePhase } as any, 's1');

      expect(summaryOf()).not.toHaveProperty('throwTitle');
    });
  });

  describe('sendFullState effects snapshot (D-14)', () => {
    const mockLobby: any = { id: 'TEST-LOBBY', players: [], gamePhase: 'lobby' };
    const effects = [
      { targetKind: 'boss', effectType: 'attack_slow', value: 40, remainingMs: 3000, durationMs: 8000 },
    ];

    function build(withSnapshot: boolean) {
      const getEffectsSnapshot = vi.fn((_lobbyId: string) => effects as any);
      const e = new ClientEventEmitter({
        io: mockIo,
        eventBus: new ScopedEventBus(),
        sequencer: new LobbyEventSequencer(),
        ...(withSnapshot ? { getEffectsSnapshot } : {}),
      });
      return { e, getEffectsSnapshot };
    }

    it('emits full_state then combat:effects_snapshot to the target socket', () => {
      const { e, getEffectsSnapshot } = build(true);
      e.sendFullState('TEST-LOBBY', mockLobby, 'socket-1');

      expect(emittedEvents.map((x) => [x.room, x.event])).toEqual([
        ['socket-1', 'system:full_state'],
        ['socket-1', 'combat:effects_snapshot'],
      ]);
      expect(emittedEvents[1].data).toEqual({ effects });
      expect(getEffectsSnapshot).toHaveBeenCalledTimes(1);
      expect(getEffectsSnapshot).toHaveBeenCalledWith('TEST-LOBBY');
    });

    it('sends both to the lobby room when no socketId is given', () => {
      const { e } = build(true);
      e.sendFullState('TEST-LOBBY', mockLobby);

      expect(emittedEvents.map((x) => [x.room, x.event])).toEqual([
        ['TEST-LOBBY', 'system:full_state'],
        ['TEST-LOBBY', 'combat:effects_snapshot'],
      ]);
    });

    it('emits only full_state when getEffectsSnapshot is not provided', () => {
      const { e } = build(false);
      e.sendFullState('TEST-LOBBY', mockLobby, 'socket-1');

      expect(emittedEvents.map((x) => x.event)).toEqual(['system:full_state']);
    });

    it('still emits combat:effects_snapshot with an empty list', () => {
      const e = new ClientEventEmitter({
        io: mockIo,
        eventBus: new ScopedEventBus(),
        sequencer: new LobbyEventSequencer(),
        getEffectsSnapshot: () => [],
      });
      e.sendFullState('TEST-LOBBY', mockLobby, 'socket-1');

      expect(emittedEvents[1]).toMatchObject({ event: 'combat:effects_snapshot', data: { effects: [] } });
    });
  });

  describe('estimation:discussion_status bridge (WR-01)', () => {
    it('forwards ticketId and teamStatuses with seq and timestamp, no lobbyId', () => {
      const agreed = { status: 'agreed', value: 5, votedValues: [5] };
      const absent = { status: 'absent', votedValues: [] };
      eventBus.emit('estimation:discussion_status', {
        lobbyId: 'TEST-LOBBY',
        ticketId: 't1',
        teamStatuses: { developers: agreed, qa: absent },
        voterIds: ['p1'],
      } as any);
      expect(emittedEvents).toHaveLength(1);
      const { event, data } = emittedEvents[0];
      expect(event).toBe('estimation:discussion_status');
      expect(data.ticketId).toBe('t1');
      expect(data.teamStatuses.developers).toEqual(agreed);
      expect(data.voterIds).toEqual(['p1']);
      expect(data.seq).toBe(1);
      expect(data.timestamp).toBeTypeOf('number');
      expect('lobbyId' in data).toBe(false);
    });
  });

  // =============================================================================
  // Vote Masking
  // =============================================================================

  describe('Vote masking', () => {
    it('masks vote value in estimation:vote_cast', () => {
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-1',
        vote: 8,
        team: 'developers',
      });

      expect(emittedEvents).toHaveLength(1);
      expect(emittedEvents[0].data).toMatchObject({
        playerId: 'player-1',
        team: 'developers',
        hasVoted: true,
      });
      expect(emittedEvents[0].data.vote).toBeUndefined();
    });
  });

  // =============================================================================
  // Sequence Numbers
  // =============================================================================

  describe('Sequence numbers', () => {
    it('starts sequence at 1 for first event', () => {
      eventBus.emit('session:player_joined', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-1',
        playerName: 'Alice',
        team: 'developers',
      });

      expect(emittedEvents[0].data.seq).toBe(1);
    });

    it('increments sequence for subsequent events', () => {
      eventBus.emit('session:player_joined', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-1',
        playerName: 'Alice',
        team: 'developers',
      });
      eventBus.emit('session:player_joined', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-2',
        playerName: 'Bob',
        team: 'developers',
      });
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-1',
        vote: 5,
        team: 'developers',
      });

      expect(emittedEvents[0].data.seq).toBe(1);
      expect(emittedEvents[1].data.seq).toBe(2);
      expect(emittedEvents[2].data.seq).toBe(3);
    });

    it('maintains independent sequences for different lobbies', () => {
      eventBus.emit('session:player_joined', {
        lobbyId: 'LOBBY-A',
        playerId: 'player-1',
        playerName: 'Alice',
        team: 'developers',
      });
      eventBus.emit('session:player_joined', {
        lobbyId: 'LOBBY-B',
        playerId: 'player-2',
        playerName: 'Bob',
        team: 'developers',
      });
      eventBus.emit('session:player_joined', {
        lobbyId: 'LOBBY-A',
        playerId: 'player-3',
        playerName: 'Charlie',
        team: 'developers',
      });

      const lobbyAEvents = emittedEvents.filter((e) => e.room === 'LOBBY-A');
      const lobbyBEvents = emittedEvents.filter((e) => e.room === 'LOBBY-B');

      expect(lobbyAEvents[0].data.seq).toBe(1);
      expect(lobbyAEvents[1].data.seq).toBe(2);
      expect(lobbyBEvents[0].data.seq).toBe(1);
    });
  });

  // =============================================================================
  // Event Buffering
  // =============================================================================

  describe('Event buffering', () => {
    it('buffers emitted events', () => {
      eventBus.emit('session:player_joined', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-1',
        playerName: 'Alice',
        team: 'developers',
      });
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-1',
        vote: 5,
        team: 'developers',
      });

      const missed = emitter.getMissedEvents('TEST-LOBBY', 0);
      expect(missed).not.toBeNull();
      expect(missed).toHaveLength(2);
      expect(missed![0].seq).toBe(1);
      expect(missed![1].seq).toBe(2);
    });

    it('returns missed events after given sequence', () => {
      eventBus.emit('session:player_joined', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-1',
        playerName: 'Alice',
        team: 'developers',
      });
      eventBus.emit('session:player_joined', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-2',
        playerName: 'Bob',
        team: 'developers',
      });
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-1',
        vote: 5,
        team: 'developers',
      });

      const missed = emitter.getMissedEvents('TEST-LOBBY', 1);
      expect(missed).not.toBeNull();
      expect(missed).toHaveLength(2);
      expect(missed![0].seq).toBe(2);
      expect(missed![1].seq).toBe(3);
    });

    it('clears buffer on cleanup', () => {
      eventBus.emit('session:player_joined', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-1',
        playerName: 'Alice',
        team: 'developers',
      });

      emitter.cleanup('TEST-LOBBY');

      const missed = emitter.getMissedEvents('TEST-LOBBY', 0);
      expect(missed).toBeNull();
    });
  });

  // =============================================================================
  // Cleanup
  // =============================================================================

  describe('Cleanup', () => {
    it('cleans up on session:lobby_destroyed', () => {
      eventBus.emit('session:player_joined', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-1',
        playerName: 'Alice',
        team: 'developers',
      });

      // Emit lobby destroyed
      eventBus.emit('session:lobby_destroyed', {
        lobbyId: 'TEST-LOBBY',
      });

      // Should have NO Socket.IO emission for lobby_destroyed
      const destroyedEvents = emittedEvents.filter(
        (e) => e.event === 'session:lobby_destroyed'
      );
      expect(destroyedEvents).toHaveLength(0);

      // Sequencer should be cleaned up
      const missed = emitter.getMissedEvents('TEST-LOBBY', 0);
      expect(missed).toBeNull();
    });

    it('keeps seq running across combat:cleanup_complete (new boss in the same lobby)', () => {
      eventBus.emit('combat:boss_damaged', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-1',
        damage: 15,
        bossHealth: 85,
      });
      eventBus.emit('combat:boss_damaged', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-1',
        damage: 10,
        bossHealth: 75,
      });

      // A new boss runs combat cleanup while clients stay connected.
      eventBus.emit('combat:cleanup_complete', {
        lobbyId: 'TEST-LOBBY',
      });

      eventBus.emit('combat:boss_damaged', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-1',
        damage: 5,
        bossHealth: 95,
      });

      // Still no wire emission for cleanup_complete itself
      expect(emittedEvents.filter((e) => e.event === 'combat:cleanup_complete')).toHaveLength(0);

      // seq keeps counting: a reset to 1 would make clients drop the event as a duplicate
      const seqs = emittedEvents
        .filter((e) => e.event === 'combat:boss_damaged')
        .map((e) => (e.data as { seq: number }).seq);
      expect(seqs).toEqual([1, 2, 3]);

      // Events from before the cleanup are still recoverable
      const missed = emitter.getMissedEvents('TEST-LOBBY', 0);
      expect(missed?.map((m) => m.seq)).toEqual([1, 2, 3]);
    });

    it('explicit cleanup() method works', () => {
      eventBus.emit('session:player_joined', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-1',
        playerName: 'Alice',
        team: 'developers',
      });

      emitter.cleanup('TEST-LOBBY');

      const missed = emitter.getMissedEvents('TEST-LOBBY', 0);
      expect(missed).toBeNull();
    });
  });

  // =============================================================================
  // sendFullState
  // =============================================================================

  describe('sendFullState', () => {
    it('emits system:full_state to entire lobby', () => {
      const mockLobby: any = {
        id: 'TEST-LOBBY',
        players: [],
        gamePhase: 'lobby',
      };

      emitter.sendFullState('TEST-LOBBY', mockLobby);

      expect(emittedEvents).toHaveLength(1);
      expect(emittedEvents[0]).toMatchObject({
        room: 'TEST-LOBBY',
        event: 'system:full_state',
      });
      expect(emittedEvents[0].data.lobby).toBe(mockLobby);
      expect(emittedEvents[0].data.seq).toBeTypeOf('number');
      expect(emittedEvents[0].data.timestamp).toBeTypeOf('number');
    });

    it('emits system:full_state to specific socket', () => {
      const mockLobby: any = {
        id: 'TEST-LOBBY',
        players: [],
        gamePhase: 'lobby',
      };

      emitter.sendFullState('TEST-LOBBY', mockLobby, 'socket-123');

      expect(emittedEvents).toHaveLength(1);
      expect(emittedEvents[0]).toMatchObject({
        room: 'socket-123',
        event: 'system:full_state',
      });
    });

    it('includes current sequence in full state', () => {
      // Generate some events first
      eventBus.emit('session:player_joined', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-1',
        playerName: 'Alice',
        team: 'developers',
      });
      eventBus.emit('session:player_joined', {
        lobbyId: 'TEST-LOBBY',
        playerId: 'player-2',
        playerName: 'Bob',
        team: 'developers',
      });

      emittedEvents = []; // Reset

      const mockLobby: any = {
        id: 'TEST-LOBBY',
        players: [],
        gamePhase: 'lobby',
      };

      emitter.sendFullState('TEST-LOBBY', mockLobby);

      expect(emittedEvents[0].data.seq).toBe(2); // Current sequence after 2 events
    });
  });

  // =============================================================================
  // redactLobbyForWire — pre-reveal vote secrecy (Security: H-3)
  // =============================================================================

  describe('redactLobbyForWire', () => {
    const makeLobby = (gamePhase: string): any => {
      // teams share the same Player objects as players (SessionManager.updateTeamAssignments)
      const players = [
        { id: 'p1', name: 'Alice', currentScore: 8, hasSubmittedScore: true },
        { id: 'p2', name: 'Bob', currentScore: 13, hasSubmittedScore: true },
        { id: 'p3', name: 'Carol', currentScore: undefined, hasSubmittedScore: false },
        { id: 'p4', name: 'Dan', currentScore: '?', hasSubmittedScore: true },
      ];
      return {
        id: 'TEST-LOBBY',
        gamePhase,
        players,
        teams: {
          developers: [players[0], players[2]],
          qa: [players[1]],
          spectators: [players[3]],
        },
      };
    };

    it.each(['battle', 'scoring'])('redacts teams[*] entries in the secret %s phase', (phase) => {
      const lobby = makeLobby(phase);
      const redacted = redactLobbyForWire(lobby);
      for (const team of ['developers', 'qa', 'spectators'] as const) {
        for (const p of redacted.teams[team]) expect(p.currentScore).toBeUndefined();
      }
      expect(redacted.teams.developers[0].hasSubmittedScore).toBe(true);
      expect(JSON.stringify(redacted)).not.toMatch(/"currentScore"/);
      // source untouched
      expect(lobby.players[0].currentScore).toBe(8);
      expect(lobby.teams.developers[0].currentScore).toBe(8);
    });

    it('does not throw when the lobby has no teams', () => {
      const lobby = makeLobby('battle');
      delete lobby.teams;
      const redacted = redactLobbyForWire(lobby);
      expect(redacted.players[0].currentScore).toBeUndefined();
    });

    it('redacts a team entry whose id is not in players', () => {
      const lobby = makeLobby('battle');
      lobby.teams.qa.push({ id: 'ghost', name: 'Ghost', currentScore: 5, hasSubmittedScore: true });
      const redacted = redactLobbyForWire(lobby);
      expect(redacted.teams.qa[1].currentScore).toBeUndefined();
      expect(redacted.teams.qa[1].hasSubmittedScore).toBe(true);
    });

    describe('redactPlayerForWire', () => {
      const player: any = { id: 'p1', name: 'A', currentScore: 5, hasSubmittedScore: true };
      it.each(['battle', 'scoring'])('strips currentScore in %s but keeps hasSubmittedScore', (phase) => {
        const out = redactPlayerForWire(player, phase);
        expect(out.currentScore).toBeUndefined();
        expect(out.hasSubmittedScore).toBe(true);
        expect(player.currentScore).toBe(5);
      });
      it('returns the same reference in discussion', () => {
        expect(redactPlayerForWire(player, 'discussion')).toBe(player);
      });
      it('returns the same reference when there is no score', () => {
        const p: any = { id: 'p2', name: 'B', hasSubmittedScore: false };
        expect(redactPlayerForWire(p, 'battle')).toBe(p);
      });
    });

    it.each(['battle', 'scoring'])(
      'strips currentScore during the secret %s phase but keeps hasSubmittedScore',
      (phase) => {
        const redacted = redactLobbyForWire(makeLobby(phase));
        expect(redacted.players.map((p: any) => p.currentScore)).toEqual([
          undefined,
          undefined,
          undefined,
          undefined,
        ]);
        // "X has voted" indicators must still work
        expect(redacted.players.map((p: any) => p.hasSubmittedScore)).toEqual([
          true,
          true,
          false,
          true,
        ]);
      }
    );

    it.each(['lobby', 'reveal', 'discussion', 'victory', 'game_over'])(
      'leaves scores intact during the non-secret %s phase',
      (phase) => {
        const lobby = makeLobby(phase);
        const redacted = redactLobbyForWire(lobby);
        // Same reference returned (no needless clone) and scores preserved
        expect(redacted).toBe(lobby);
        expect(redacted.players[0].currentScore).toBe(8);
      }
    );

    it('does not mutate the source lobby', () => {
      const lobby = makeLobby('battle');
      redactLobbyForWire(lobby);
      expect(lobby.players[0].currentScore).toBe(8);
    });
  });

  describe('sendFullState redaction (Security: H-3)', () => {
    it('never puts a submitted currentScore on the wire during battle', () => {
      const mockLobby: any = {
        id: 'TEST-LOBBY',
        gamePhase: 'battle',
        players: [{ id: 'p1', name: 'Alice', currentScore: 21, hasSubmittedScore: true }],
      };

      emitter.sendFullState('TEST-LOBBY', mockLobby, 'socket-123');

      const wireLobby = emittedEvents[0].data.lobby;
      expect(wireLobby.players[0].currentScore).toBeUndefined();
      expect(wireLobby.players[0].hasSubmittedScore).toBe(true);
      // Source lobby is untouched
      expect(mockLobby.players[0].currentScore).toBe(21);
    });
  });

  // =============================================================================
  // All Domain Events
  // =============================================================================

  describe('All domain events are bridged', () => {
    it('bridges session events', () => {
      const sessionEvents = [
        'session:player_joined',
        'session:player_left',
        'session:host_changed',
        'session:phase_changed',
      ];

      eventBus.emit('session:player_joined', {
        lobbyId: 'TEST',
        playerId: 'p1',
        playerName: 'Alice',
        team: 'developers',
      });
      eventBus.emit('session:player_left', {
        lobbyId: 'TEST',
        playerId: 'p1',
      });
      eventBus.emit('session:host_changed', {
        lobbyId: 'TEST',
        oldHostId: 'p1',
        newHostId: 'p2',
        newHostName: 'Bob',
      });
      eventBus.emit('session:phase_changed', {
        lobbyId: 'TEST',
        oldPhase: 'lobby',
        newPhase: 'battle',
      });

      expect(emittedEvents.map((e) => e.event)).toEqual(sessionEvents);
    });

    it('bridges removedName only for a removed player (Phase 64)', () => {
      eventBus.emit('session:player_left', { lobbyId: 'L1', playerId: 'p1' });
      eventBus.emit('session:player_left', { lobbyId: 'L1', playerId: 'p2', removedName: 'Sam' });

      expect(emittedEvents[0].data).not.toHaveProperty('removedName');
      expect(emittedEvents[1].data).toMatchObject({ playerId: 'p2', removedName: 'Sam' });
    });

    it('bridges session:phase_changed with the next boss', () => {
      eventBus.emit('session:phase_changed', {
        lobbyId: 'L1', oldPhase: 'discussion', newPhase: 'next_level', nextBossSprite: 'heisenbug.png',
      });
      expect(emittedEvents[0]).toMatchObject({
        event: 'session:phase_changed',
        data: { newPhase: 'next_level', nextBossSprite: 'heisenbug.png' },
      });
    });

    it('bridges session:host_changed with newHostName', () => {
      eventBus.emit('session:host_changed', {
        lobbyId: 'L1', oldHostId: 'a', newHostId: 'b', newHostName: 'Bob',
      });
      expect(emittedEvents[0]).toMatchObject({
        room: 'L1',
        event: 'session:host_changed',
        data: { oldHostId: 'a', newHostId: 'b', newHostName: 'Bob', seq: expect.any(Number), timestamp: expect.any(Number) },
      });
    });

    it('bridges session:co_hosts_changed', () => {
      eventBus.emit('session:co_hosts_changed', {
        lobbyId: 'L1', coHostIds: ['c1'], changedPlayerId: 'c1', added: true,
      });
      expect(emittedEvents[0]).toMatchObject({
        room: 'L1',
        event: 'session:co_hosts_changed',
        data: { coHostIds: ['c1'], changedPlayerId: 'c1', added: true, seq: expect.any(Number), timestamp: expect.any(Number) },
      });
    });

    it('bridges session:player_connection_changed', () => {
      eventBus.emit('session:player_connection_changed', {
        lobbyId: 'L1', playerId: 'p1', connected: false,
      });
      expect(emittedEvents[0]).toMatchObject({
        room: 'L1',
        event: 'session:player_connection_changed',
        data: { playerId: 'p1', connected: false, seq: expect.any(Number), timestamp: expect.any(Number) },
      });
    });

    it('bridges estimation events', () => {
      eventBus.emit('estimation:vote_cast', {
        lobbyId: 'TEST',
        playerId: 'p1',
        vote: 5,
        team: 'developers',
      });
      expect(emittedEvents.map((e) => e.event)).toEqual([
        'estimation:vote_cast',
      ]);
    });

    it('bridges combat events', () => {
      eventBus.emit('combat:boss_damaged', {
        lobbyId: 'TEST',
        playerId: 'p1',
        damage: 15,
        bossHealth: 85,
      });
      eventBus.emit('combat:player_damaged', {
        lobbyId: 'TEST',
        playerId: 'p1',
        damage: 10,
        playerHealth: 90,
      });
      eventBus.emit('combat:boss_defeated', {
        lobbyId: 'TEST',
        bossId: 'boss-1',
      });

      expect(emittedEvents.map((e) => e.event)).toEqual([
        'combat:boss_damaged',
        'combat:player_damaged',
        'combat:boss_defeated',
      ]);
    });
  });
  describe('item and cooldown events (Phase 60)', () => {
    const awarded = { lobbyId: 'L1', playerId: 'p1', itemType: 'bomb' as const, newCount: 1 };
    const applied = {
      lobbyId: 'L1', playerId: 'p1', itemType: 'cleanse' as const, effectType: 'cleanse',
      value: 0, durationMs: null, targetIds: ['p1'],
    };

    it('sends item:awarded without a fromPlayerId property when nobody gave it', () => {
      eventBus.emit('item:awarded', awarded);

      expect(Object.prototype.hasOwnProperty.call(emittedEvents[0].data, 'fromPlayerId')).toBe(false);
      expect(Object.keys(emittedEvents[0].data).sort()).toEqual(
        ['itemType', 'newCount', 'playerId', 'seq', 'timestamp'],
      );
    });

    it('sends the giver on item:awarded', () => {
      eventBus.emit('item:awarded', { ...awarded, fromPlayerId: 'p2' });

      expect(emittedEvents[0].data).toMatchObject({ playerId: 'p1', fromPlayerId: 'p2' });
    });

    it('sends removed on item:effect_applied only when set', () => {
      eventBus.emit('item:effect_applied', applied);
      eventBus.emit('item:effect_applied', { ...applied, removed: ['silenced'] });

      expect(emittedEvents[0].data).not.toHaveProperty('removed');
      expect(emittedEvents[1].data.removed).toEqual(['silenced']);
    });

    it('copies item fields by name (T-60-01)', () => {
      eventBus.emit('item:awarded', { ...awarded, extra: 'never' } as any);
      eventBus.emit('item:effect_applied', { ...applied, extra: 'never' } as any);

      for (const { data } of emittedEvents) expect(data).not.toHaveProperty('extra');
    });

    it('sends ability:cooldowns_reset to the lobby with seq and timestamp', () => {
      eventBus.emit('ability:cooldowns_reset', { lobbyId: 'L1', playerId: 'p1' });

      expect(emittedEvents).toEqual([{
        room: 'L1',
        event: 'ability:cooldowns_reset',
        data: { playerId: 'p1', seq: 1, timestamp: expect.any(Number) },
      }]);
    });

    it('keeps the source of a boss hit off the wire', () => {
      eventBus.emit('combat:boss_damaged', {
        lobbyId: 'L1', playerId: 'p1', damage: 100, bossHealth: 900, source: 'item',
      });

      expect(emittedEvents[0].data).not.toHaveProperty('source');
    });
  });

  describe('seatIndex (D-35)', () => {
    it('bridges seatIndex on session:player_joined', () => {
      eventBus.emit('session:player_joined', {
        lobbyId: 'TEST-LOBBY', playerId: 'p1', playerName: 'A', team: 'developers', seatIndex: 2,
      });
      expect(emittedEvents[0].data.seatIndex).toBe(2);
    });

    it('bridges seatIndex on session:team_changed, undefined stays undefined', () => {
      eventBus.emit('session:team_changed', {
        lobbyId: 'TEST-LOBBY', playerId: 'p1', oldTeam: 'qa', newTeam: 'developers', seatIndex: 0,
      });
      eventBus.emit('session:team_changed', {
        lobbyId: 'TEST-LOBBY', playerId: 'p1', oldTeam: 'developers', newTeam: 'spectators',
      });
      expect(emittedEvents[0].data.seatIndex).toBe(0);
      expect(emittedEvents[1].data.seatIndex).toBeUndefined();
    });

    it.each(['battle', 'scoring'])('redactLobbyForWire keeps seatIndex in %s', (phase) => {
      const players = [
        { id: 'p1', name: 'A', currentScore: 8, hasSubmittedScore: true, seatIndex: 0 },
        { id: 'p2', name: 'B', currentScore: 5, hasSubmittedScore: true, seatIndex: 1 },
      ];
      const lobby: any = {
        id: 'L', gamePhase: phase, players,
        teams: { developers: [players[0]], qa: [players[1]], spectators: [] },
      };
      const out = redactLobbyForWire(lobby);
      expect(out.players.map((p: any) => p.seatIndex)).toEqual([0, 1]);
      expect(out.teams.developers[0].seatIndex).toBe(0);
      expect(out.teams.qa[0].seatIndex).toBe(1);
      expect(JSON.stringify(out)).not.toMatch(/"currentScore"/);
    });
  });
});
