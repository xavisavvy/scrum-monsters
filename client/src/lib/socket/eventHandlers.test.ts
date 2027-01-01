import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { Boss, Lobby, Player } from '@shared/gameEvents';
import { useItemStore } from '../stores/useItemStore';
import { useAbilities } from '../stores/useAbilities';
import { setupEventHandlers, teardownEventHandlers } from './eventHandlers';
import { teardownSyncedHandlers } from './eventHandlerUtils';
import { useEventSync } from '../stores/useEventSync';
import { useGameState } from '../stores/useGameState';
import { useThrowStore } from '@/components/game/simple/table/throwStore';

/**
 * Phase 45-01 regression coverage for socket schema drift bugs C1/C2/C3/C5
 * (see .planning/phases/45-socket-schema-drift-reconciliation/45-RESEARCH.md).
 *
 * Each test installs a mock socket that records its .on() registrations,
 * runs setupEventHandlers against it, fishes out the handler under test, and
 * invokes it with a payload shaped exactly as the server bridge sends.
 */

type Handler = (data: unknown) => void;

type AnyHandler = (event: string, data: unknown) => void;

function makeMockSocket(): {
  socket: any;
  handlers: Map<string, Handler>;
  /** Deliver an incoming event as socket.io-client does: onAny listeners first, then the event's own. */
  deliver: (event: string, data: unknown) => void;
} {
  const handlers = new Map<string, Handler>();
  const anyHandlers: AnyHandler[] = [];
  const socket = {
    on: vi.fn((event: string, handler: Handler) => {
      handlers.set(event, handler);
    }),
    off: vi.fn(),
    onAny: vi.fn((handler: AnyHandler) => {
      anyHandlers.push(handler);
    }),
    offAny: vi.fn((handler: AnyHandler) => {
      const i = anyHandlers.indexOf(handler);
      if (i >= 0) anyHandlers.splice(i, 1);
    }),
    emit: vi.fn(),
    // Mirrors socket.io-client Emitter.listeners — used by the H1 recovery
    // re-dispatch bridge to re-apply buffered/missed events.
    listeners: vi.fn((event: string) => (handlers.has(event) ? [handlers.get(event)!] : [])),
  };
  const deliver = (event: string, data: unknown) => {
    anyHandlers.slice().forEach((fn) => fn(event, data));
    handlers.get(event)?.(data);
  };
  return { socket, handlers, deliver };
}

function seedBoss(): Boss {
  return {
    id: 'boss-1',
    name: 'Goblin',
    type: 'goblin',
    maxHealth: 200,
    currentHealth: 100,
    defeated: false,
  } as unknown as Boss;
}

function seedLobby(boss: Boss): Lobby {
  return {
    id: 'lobby-1',
    hostId: 'host',
    players: [],
    teams: { developers: [], qa: [], spectators: [] },
    gamePhase: 'battle',
    boss,
    tickets: [],
    completedTickets: [],
  } as unknown as Lobby;
}

describe('Phase 45-01 handler regression coverage', () => {
  beforeEach(() => {
    useEventSync.getState().reset();
    // useGameState has no explicit reset; null out the keys we touch.
    useGameState.setState({ currentLobby: null, currentBoss: null });
  });

  describe('C1: combat:boss_healed reads data.newHp (was data.newHealth)', () => {
    it('sets currentBoss.currentHealth to the wire newHp value', () => {
      const { socket, handlers } = makeMockSocket();
      setupEventHandlers(socket);

      const boss = seedBoss();
      const lobby = seedLobby(boss);
      useGameState.setState({ currentBoss: boss, currentLobby: lobby });

      const handler = handlers.get('combat:boss_healed');
      expect(handler).toBeDefined();

      handler!({ healAmount: 25, newHp: 175, seq: 1, timestamp: Date.now() });

      const state = useGameState.getState();
      expect(state.currentBoss!.currentHealth).toBe(175);
      expect(state.currentLobby!.boss!.currentHealth).toBe(175);
      // Regression guard: a payload missing newHp would have set this to undefined.
      expect(typeof state.currentBoss!.currentHealth).toBe('number');
    });

    it('handles a series of heals without losing the running total', () => {
      const { socket, handlers } = makeMockSocket();
      setupEventHandlers(socket);

      const boss = seedBoss();
      useGameState.setState({ currentBoss: boss });

      const handler = handlers.get('combat:boss_healed')!;
      handler({ healAmount: 25, newHp: 125, seq: 1, timestamp: 0 });
      handler({ healAmount: 25, newHp: 150, seq: 2, timestamp: 0 });
      handler({ healAmount: 50, newHp: 200, seq: 3, timestamp: 0 });

      expect(useGameState.getState().currentBoss!.currentHealth).toBe(200);
    });
  });
});

describe('Phase 45-04 broken-feature restoration handler coverage', () => {
  beforeEach(() => {
    useEventSync.getState().reset();
    useGameState.setState({
      currentLobby: null,
      currentBoss: null,
      revivalSessions: {},
      pendingDamageEvents: [],
    });
  });

  describe('Revival UX (combat:revival_started / _progress / _cancelled)', () => {
    it('combat:revival_started inserts a session keyed by targetId with percent 0', () => {
      const { socket, handlers } = makeMockSocket();
      setupEventHandlers(socket);

      handlers.get('combat:revival_started')!({
        reviverId: 'cleric-1',
        targetId: 'warrior-1',
        durationMs: 3000,
        seq: 1,
        timestamp: 0,
      });

      const sessions = useGameState.getState().revivalSessions;
      expect(sessions['warrior-1']).toMatchObject({
        reviverId: 'cleric-1',
        targetId: 'warrior-1',
        percent: 0,
        durationMs: 3000,
      });
    });

    it('combat:revival_progress updates percent on an existing session', () => {
      const { socket, handlers } = makeMockSocket();
      setupEventHandlers(socket);

      handlers.get('combat:revival_started')!({
        reviverId: 'cleric-1',
        targetId: 'warrior-1',
        durationMs: 3000,
        seq: 1,
        timestamp: 0,
      });
      handlers.get('combat:revival_progress')!({
        reviverId: 'cleric-1',
        targetId: 'warrior-1',
        percent: 50,
        remainingMs: 1500,
        seq: 2,
        timestamp: 0,
      });

      expect(useGameState.getState().revivalSessions['warrior-1'].percent).toBe(50);
    });

    it('combat:revival_progress is a no-op if no session exists for the targetId', () => {
      const { socket, handlers } = makeMockSocket();
      setupEventHandlers(socket);

      handlers.get('combat:revival_progress')!({
        reviverId: 'cleric-1',
        targetId: 'ghost',
        percent: 50,
        remainingMs: 1500,
        seq: 1,
        timestamp: 0,
      });

      expect(useGameState.getState().revivalSessions).toEqual({});
    });

    it('combat:revival_cancelled removes the session', () => {
      const { socket, handlers } = makeMockSocket();
      setupEventHandlers(socket);

      handlers.get('combat:revival_started')!({
        reviverId: 'cleric-1',
        targetId: 'warrior-1',
        durationMs: 3000,
        seq: 1,
        timestamp: 0,
      });
      handlers.get('combat:revival_cancelled')!({
        reviverId: 'cleric-1',
        targetId: 'warrior-1',
        reason: 'cancelled_by_reviver',
        seq: 2,
        timestamp: 0,
      });

      expect(useGameState.getState().revivalSessions['warrior-1']).toBeUndefined();
    });

    it('combat:player_revived also clears any in-flight revival session', () => {
      const { socket, handlers } = makeMockSocket();
      setupEventHandlers(socket);

      const lobby = seedLobby(seedBoss());
      useGameState.setState({
        currentLobby: { ...lobby, playerCombatStates: { 'warrior-1': { hp: 0, maxHp: 100, isDowned: true } } } as unknown as Lobby,
      });

      handlers.get('combat:revival_started')!({
        reviverId: 'cleric-1',
        targetId: 'warrior-1',
        durationMs: 3000,
        seq: 1,
        timestamp: 0,
      });
      handlers.get('combat:player_revived')!({
        playerId: 'warrior-1',
        reviverId: 'cleric-1',
        newHp: 50,
        seq: 2,
        timestamp: 0,
      });

      expect(useGameState.getState().revivalSessions['warrior-1']).toBeUndefined();
    });
  });

  describe('combat:player_healed (floating-heal popup)', () => {
    it('writes new hp and pushes a heal-type entry into pendingDamageEvents', () => {
      const { socket, handlers } = makeMockSocket();
      setupEventHandlers(socket);

      const lobby = seedLobby(seedBoss());
      useGameState.setState({
        currentLobby: { ...lobby, playerCombatStates: { 'warrior-1': { hp: 10, maxHp: 100, isDowned: false } } } as unknown as Lobby,
      });

      handlers.get('combat:player_healed')!({
        playerId: 'warrior-1',
        healerId: 'cleric-1',
        healAmount: 40,
        newHp: 50,
        seq: 1,
        timestamp: 0,
      });

      const state = useGameState.getState();
      expect(state.currentLobby!.playerCombatStates['warrior-1'].hp).toBe(50);
      expect(state.pendingDamageEvents).toHaveLength(1);
      expect(state.pendingDamageEvents[0]).toMatchObject({
        playerId: 'warrior-1',
        amount: 40,
        type: 'heal',
      });
    });

    it('clears isDowned when heal brings hp above 0', () => {
      const { socket, handlers } = makeMockSocket();
      setupEventHandlers(socket);

      const lobby = seedLobby(seedBoss());
      useGameState.setState({
        currentLobby: { ...lobby, playerCombatStates: { 'warrior-1': { hp: 0, maxHp: 100, isDowned: true } } } as unknown as Lobby,
      });

      handlers.get('combat:player_healed')!({
        playerId: 'warrior-1',
        healerId: 'cleric-1',
        healAmount: 50,
        newHp: 50,
        seq: 1,
        timestamp: 0,
      });

      expect(useGameState.getState().currentLobby!.playerCombatStates['warrior-1'].isDowned).toBe(false);
    });
  });

  describe('combat:shield_absorbed (shield block feedback)', () => {
    beforeEach(() => {
      useGameState.setState({ shieldBlocks: {}, pendingDamageEvents: [] });
    });

    it('records the block on the shielded player without touching hp', () => {
      const { socket, handlers } = makeMockSocket();
      setupEventHandlers(socket);

      const lobby = seedLobby(seedBoss());
      useGameState.setState({
        currentLobby: { ...lobby, playerCombatStates: { 'paladin-1': { hp: 80, maxHp: 100, isDowned: false } } } as unknown as Lobby,
      });

      handlers.get('combat:shield_absorbed')!({
        playerId: 'paladin-1',
        absorbed: 20,
        shieldRemaining: 20,
        seq: 1,
        timestamp: 0,
      });

      const state = useGameState.getState();
      expect(state.shieldBlocks['paladin-1']).toEqual({ id: 'shield-paladin-1-1', amount: 20 });
      expect(state.currentLobby!.playerCombatStates['paladin-1'].hp).toBe(80);
      expect(state.pendingDamageEvents).toHaveLength(0);
    });

    it('gives each absorbed hit a new id so repeat blocks re-trigger', () => {
      const { socket, handlers } = makeMockSocket();
      setupEventHandlers(socket);
      useGameState.setState({ currentLobby: seedLobby(seedBoss()) });

      handlers.get('combat:shield_absorbed')!({ playerId: 'paladin-1', absorbed: 20, shieldRemaining: 20, seq: 1, timestamp: 0 });
      const first = useGameState.getState().shieldBlocks['paladin-1'];
      handlers.get('combat:shield_absorbed')!({ playerId: 'paladin-1', absorbed: 20, shieldRemaining: 0, seq: 2, timestamp: 0 });
      const second = useGameState.getState().shieldBlocks['paladin-1'];

      expect(second.id).not.toBe(first.id);
      expect(second.amount).toBe(20);
    });
  });

  describe('YouTube sync', () => {
    it('youtube_play_synced dispatches playYoutubeAudio with the wire videoId', async () => {
      // Mock useAudio via dynamic import; the handler reads useAudio.getState().
      const { useAudio } = await import('../stores/useAudio');
      const playSpy = vi.fn();
      const original = useAudio.getState().playYoutubeAudio;
      useAudio.setState({ playYoutubeAudio: playSpy });

      const { socket, handlers } = makeMockSocket();
      setupEventHandlers(socket);

      handlers.get('youtube_play_synced')!({ videoId: 'abc123', url: 'https://youtu.be/abc123' });

      expect(playSpy).toHaveBeenCalledWith('abc123');
      useAudio.setState({ playYoutubeAudio: original });
    });

    it('youtube_play_synced is a no-op if videoId is missing', async () => {
      const { useAudio } = await import('../stores/useAudio');
      const playSpy = vi.fn();
      const original = useAudio.getState().playYoutubeAudio;
      useAudio.setState({ playYoutubeAudio: playSpy });

      const { socket, handlers } = makeMockSocket();
      setupEventHandlers(socket);

      handlers.get('youtube_play_synced')!({ url: 'https://youtu.be/abc123' });

      expect(playSpy).not.toHaveBeenCalled();
      useAudio.setState({ playYoutubeAudio: original });
    });

    it('youtube_stop_synced dispatches stopYoutubeAudio', async () => {
      const { useAudio } = await import('../stores/useAudio');
      const stopSpy = vi.fn();
      const original = useAudio.getState().stopYoutubeAudio;
      useAudio.setState({ stopYoutubeAudio: stopSpy });

      const { socket, handlers } = makeMockSocket();
      setupEventHandlers(socket);

      handlers.get('youtube_stop_synced')!(undefined);

      expect(stopSpy).toHaveBeenCalled();
      useAudio.setState({ stopYoutubeAudio: original });
    });
  });
});

describe('Reveal vote mirror — teams[*] populated so Discussion renders (council C1)', () => {
  beforeEach(() => {
    useEventSync.getState().reset();
    useGameState.setState({ currentLobby: null, currentBoss: null, currentPlayer: null });
  });

  function seedTeamLobby(): Lobby {
    const dev = { id: 'd1', name: 'Dev1', team: 'developers', isHost: false, avatar: 'warrior', avatarClass: 'warrior', hasSubmittedScore: true, level: 1 };
    const qa = { id: 'q1', name: 'Qa1', team: 'qa', isHost: false, avatar: 'mage', avatarClass: 'mage', hasSubmittedScore: true, level: 1 };
    return {
      id: 'lobby-1',
      hostId: 'd1',
      players: [dev, qa],
      teams: { developers: [dev], qa: [qa], spectators: [] },
      gamePhase: 'discussion',
      tickets: [],
      completedTickets: [],
    } as unknown as Lobby;
  }

  it('estimation:votes_revealed writes currentScore into BOTH players[] and teams[*]', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: seedTeamLobby() });

    handlers.get('estimation:votes_revealed')!({ votes: { d1: 8 }, team: 'developers', seq: 1, timestamp: 0 });

    const lobby = useGameState.getState().currentLobby!;
    // Council C1 regression guard: Discussion.tsx renders from teams.developers,
    // NOT players[]. A players-only write left the vote grid empty.
    expect(lobby.teams.developers[0].currentScore).toBe(8);
    expect(lobby.players.find(p => p.id === 'd1')!.currentScore).toBe(8);
  });

  it('does not clobber the first team when the second team\'s reveal arrives', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: seedTeamLobby() });

    const h = handlers.get('estimation:votes_revealed')!;
    h({ votes: { d1: 8 }, team: 'developers', seq: 1, timestamp: 0 });
    h({ votes: { q1: 5 }, team: 'qa', seq: 2, timestamp: 0 });

    const lobby = useGameState.getState().currentLobby!;
    expect(lobby.teams.developers[0].currentScore).toBe(8);
    expect(lobby.teams.qa[0].currentScore).toBe(5);
  });

  it('mirrors the local player\'s revealed score into currentPlayer (Discussion auto-select)', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    const lobby = seedTeamLobby();
    useGameState.setState({ currentLobby: lobby, currentPlayer: lobby.players[0] });

    handlers.get('estimation:votes_revealed')!({ votes: { d1: 13 }, team: 'developers', seq: 1, timestamp: 0 });

    expect(useGameState.getState().currentPlayer!.currentScore).toBe(13);
  });

  it('estimation:discussion_vote_updated also mirrors into teams[*]', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: seedTeamLobby() });

    handlers.get('estimation:discussion_vote_updated')!({ playerId: 'q1', score: 3, seq: 1, timestamp: 0 });

    const lobby = useGameState.getState().currentLobby!;
    expect(lobby.teams.qa[0].currentScore).toBe(3);
    expect(lobby.players.find(p => p.id === 'q1')!.currentScore).toBe(3);
  });
});

describe('Recovery re-applies events, not just lastSeq (council H1)', () => {
  beforeEach(() => {
    useEventSync.getState().reset();
    useEventSync.getState().setReplayDispatch(null);
    useGameState.setState({ currentLobby: null, currentBoss: null, currentPlayer: null });
  });

  function seedBattleLobby(): Lobby {
    const dev = { id: 'd1', name: 'Dev1', team: 'developers', isHost: false, avatar: 'warrior', avatarClass: 'warrior', hasSubmittedScore: true, level: 1 };
    return {
      id: 'lobby-1',
      hostId: 'd1',
      players: [dev],
      teams: { developers: [dev], qa: [], spectators: [] },
      gamePhase: 'battle',
      tickets: [],
      completedTickets: [],
    } as unknown as Lobby;
  }

  it.each([
    ['heisenbug.png', ['/images/bosses/heisenbug.png', '/images/lairs/test-lab-lair.png']],
    ['https://example.test/x.png', []],
    [undefined, []],
  ])('a phase change fetches the art of the next boss it names (%s)', (nextBossSprite, expected) => {
    const loaded: string[] = [];
    vi.stubGlobal('Image', class { set src(value: string) { loaded.push(value); } });
    try {
      const { socket, handlers } = makeMockSocket();
      setupEventHandlers(socket);
      useGameState.setState({ currentLobby: seedBattleLobby() });
      handlers.get('session:phase_changed')!({ oldPhase: 'discussion', newPhase: 'next_level', nextBossSprite, seq: 1, timestamp: 0 });
      expect(loaded).toEqual(expected);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('drains a buffered out-of-order votes_revealed once the gap is filled', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: seedBattleLobby() });

    // seq 2 arrives before seq 1 → buffered, NOT applied yet.
    handlers.get('estimation:votes_revealed')!({ votes: { d1: 8 }, team: 'developers', seq: 2, timestamp: 0 });
    expect(useGameState.getState().currentLobby!.teams.developers[0].currentScore).toBeUndefined();

    // In-order seq 1 fills the gap → drain re-dispatches seq 2 → votes applied.
    handlers.get('session:phase_changed')!({ lobbyId: 'lobby-1', oldPhase: 'battle', newPhase: 'discussion', seq: 1, timestamp: 0 });

    const lobby = useGameState.getState().currentLobby!;
    expect(lobby.gamePhase).toBe('discussion');
    // Pre-H1-fix this stayed undefined — processEventQueue advanced seq but dropped the payload.
    expect(lobby.teams.developers[0].currentScore).toBe(8);
  });

  it('applies missed votes_revealed delivered via system:missed_events', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: seedBattleLobby() });

    // Gap: seq 2 buffered while waiting for seq 1.
    handlers.get('estimation:votes_revealed')!({ votes: { d1: 5 }, team: 'developers', seq: 2, timestamp: 0 });
    expect(useGameState.getState().currentLobby!.teams.developers[0].currentScore).toBeUndefined();

    // Server replays the missing seq 1; recovery drains the contiguous seq 2 too.
    handlers.get('system:missed_events')!({
      events: [
        { event: 'session:phase_changed', data: { lobbyId: 'lobby-1', oldPhase: 'battle', newPhase: 'discussion', seq: 1, timestamp: 0 } },
      ],
    });

    // Pre-H1-fix this stayed undefined — handleMissedEventsReplay discarded payloads.
    expect(useGameState.getState().currentLobby!.teams.developers[0].currentScore).toBe(5);
  });
});

describe('MAINT-04: withTeamsDerived integration — teams never stale after setLobby', () => {
  beforeEach(() => {
    useEventSync.getState().reset();
    useGameState.setState({ currentLobby: null, currentBoss: null, currentPlayer: null });
  });

  it('session:team_changed: teams[newTeam] player has newTeam field, not oldTeam (push-before-map regression)', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);

    // Build a lobby with p1 on developers; teams mirror matches players
    useGameState.setState({
      currentLobby: {
        id: 'lobby-1',
        hostId: 'host',
        players: [{ id: 'p1', name: 'Alice', team: 'developers', isHost: false, avatar: 'warrior', avatarClass: 'warrior', level: 1 }],
        teams: { developers: [{ id: 'p1', name: 'Alice', team: 'developers', isHost: false, avatar: 'warrior', avatarClass: 'warrior', level: 1 }], qa: [], spectators: [] },
        gamePhase: 'lobby',
        tickets: [],
        completedTickets: [],
      } as any,
    });

    handlers.get('session:team_changed')!({ playerId: 'p1', oldTeam: 'developers', newTeam: 'qa', seq: 1, timestamp: Date.now() });

    const lobby = useGameState.getState().currentLobby!;
    // Regression: before fix, teams[qa] contained a player with .team === 'developers'
    const p1InQa = lobby.teams.qa.find((p: any) => p.id === 'p1');
    expect(p1InQa).toBeDefined();
    expect(p1InQa!.team).toBe('qa');
    // p1 must not appear in old team
    const p1InDevs = lobby.teams.developers.find((p: any) => p.id === 'p1');
    expect(p1InDevs).toBeUndefined();
  });

  it('session:avatar_selected: teams reflect updated avatar (was never mirrored to teams)', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);

    useGameState.setState({
      currentLobby: {
        id: 'lobby-1',
        hostId: 'host',
        players: [{ id: 'p1', name: 'Alice', team: 'qa', isHost: false, avatar: 'warrior', avatarClass: 'warrior', hasSelectedAvatar: false, level: 1 }],
        teams: { developers: [], qa: [{ id: 'p1', name: 'Alice', team: 'qa', isHost: false, avatar: 'warrior', avatarClass: 'warrior', hasSelectedAvatar: false, level: 1 }], spectators: [] },
        gamePhase: 'lobby',
        tickets: [],
        completedTickets: [],
      } as any,
    });

    handlers.get('session:avatar_selected')!({ playerId: 'p1', avatar: 'mage', seq: 1, timestamp: Date.now() });

    const lobby = useGameState.getState().currentLobby!;
    // Regression: before fix, teams[qa] still had the old avatar ('warrior')
    const p1InQa = lobby.teams.qa.find((p: any) => p.id === 'p1');
    expect(p1InQa).toBeDefined();
    expect(p1InQa!.avatar).toBe('mage');
    expect(p1InQa!.hasSelectedAvatar).toBe(true);
  });

  it('session:host_changed: teams reflect updated isHost flag (was never mirrored to teams)', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);

    useGameState.setState({
      currentLobby: {
        id: 'lobby-1',
        hostId: 'old-host',
        players: [
          { id: 'p1', name: 'Alice', team: 'developers', isHost: false, avatar: 'warrior', avatarClass: 'warrior', level: 1 },
          { id: 'old-host', name: 'Bob', team: 'developers', isHost: true, avatar: 'mage', avatarClass: 'mage', level: 1 },
        ],
        teams: {
          developers: [
            { id: 'p1', name: 'Alice', team: 'developers', isHost: false, avatar: 'warrior', avatarClass: 'warrior', level: 1 },
            { id: 'old-host', name: 'Bob', team: 'developers', isHost: true, avatar: 'mage', avatarClass: 'mage', level: 1 },
          ],
          qa: [],
          spectators: [],
        },
        gamePhase: 'lobby',
        tickets: [],
        completedTickets: [],
      } as any,
    });

    handlers.get('session:host_changed')!({ newHostId: 'p1', seq: 1, timestamp: Date.now() });

    const lobby = useGameState.getState().currentLobby!;
    // Regression: before fix, teams[developers] still had p1 with isHost === false
    const p1InDevs = lobby.teams.developers.find((p: any) => p.id === 'p1');
    expect(p1InDevs).toBeDefined();
    expect(p1InDevs!.isHost).toBe(true);
  });

  it('session:host_changed refreshes currentPlayer.isHost (D-17)', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    const me = { id: 'p1', name: 'Alice', team: 'developers', isHost: false, avatar: 'warrior', avatarClass: 'warrior', level: 1 };
    useGameState.setState({
      currentPlayer: me as any,
      currentLobby: {
        id: 'l', hostId: 'old', players: [me, { ...me, id: 'old', isHost: true }],
        teams: { developers: [me], qa: [], spectators: [] },
        gamePhase: 'lobby', tickets: [], completedTickets: [],
      } as any,
    });
    handlers.get('session:host_changed')!({ oldHostId: 'old', newHostId: 'p1', newHostName: 'Alice', seq: 1, timestamp: Date.now() });
    expect(useGameState.getState().currentPlayer!.isHost).toBe(true);
    handlers.get('session:host_changed')!({ oldHostId: 'p1', newHostId: 'old', newHostName: 'Bob', seq: 2, timestamp: Date.now() });
    expect(useGameState.getState().currentPlayer!.isHost).toBe(false);
  });

  it('session:co_hosts_changed and player_connection_changed update the lobby and honor the seq gate', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({
      currentLobby: {
        id: 'l', hostId: 'h', players: [],
        teams: { developers: [], qa: [], spectators: [] },
        gamePhase: 'lobby', tickets: [], completedTickets: [],
      } as any,
    });
    handlers.get('session:co_hosts_changed')!({ coHostIds: ['a', 'b'], changedPlayerId: 'b', added: true, seq: 1, timestamp: Date.now() });
    expect(useGameState.getState().currentLobby!.coHostIds).toEqual(['a', 'b']);
    handlers.get('session:player_connection_changed')!({ playerId: 'a', connected: false, seq: 2, timestamp: Date.now() });
    handlers.get('session:player_connection_changed')!({ playerId: 'a', connected: false, seq: 3, timestamp: Date.now() });
    expect(useGameState.getState().currentLobby!.offlinePlayerIds).toEqual(['a']);
    handlers.get('session:player_connection_changed')!({ playerId: 'a', connected: true, seq: 4, timestamp: Date.now() });
    expect(useGameState.getState().currentLobby!.offlinePlayerIds).toEqual([]);
    // a gapped seq is buffered, not applied
    handlers.get('session:co_hosts_changed')!({ coHostIds: [], changedPlayerId: 'a', added: false, seq: 99, timestamp: Date.now() });
    expect(useGameState.getState().currentLobby!.coHostIds).toEqual(['a', 'b']);
  });
});

// ============================================================================
// MAINT-09: Teardown-parity + helper-equivalence tests (Phase 51-02)
// ============================================================================

describe('MAINT-09: teardownEventHandlers parity — every on() has a matching off()', () => {
  beforeEach(() => {
    useEventSync.getState().reset();
    useGameState.setState({ currentLobby: null, currentBoss: null });
    // Clear any helper-registered events from prior tests
    teardownSyncedHandlers({ off: () => {} } as any);
  });

  it('calls off() for every event that was registered by setupEventHandlers', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);

    // Collect all events registered via socket.on (from both helpers and explicit calls)
    const registeredEvents = new Set(handlers.keys());

    // Now tear down using a fresh spy socket to capture offs
    const offCalls = new Set<string>();
    const teardownSocket = {
      off: vi.fn((event: string) => { offCalls.add(event); }),
      offAny: vi.fn(),
    } as any;

    teardownEventHandlers(teardownSocket);

    // Every event that was registered must have been torn down
    for (const event of registeredEvents) {
      expect(offCalls.has(event), `event '${event}' registered by setupEventHandlers but NOT torn down`).toBe(true);
    }
    // ...and so must the onAny seq bookkeeper
    const anyListener = socket.onAny.mock.calls[0]?.[0];
    expect(anyListener).toBeTypeOf('function');
    expect(teardownSocket.offAny).toHaveBeenCalledWith(anyListener);
  });
});

describe('MAINT-09: helper-equivalence — refactored handlers produce identical store state', () => {
  beforeEach(() => {
    useEventSync.getState().reset();
    useGameState.setState({ currentLobby: null, currentBoss: null, pendingDamageEvents: [] });
    teardownSyncedHandlers({ off: () => {} } as any);
  });

  it('session:player_left also takes the player off the offline list', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({
      currentLobby: {
        id: 'l1', hostId: 'host', players: [], offlinePlayerIds: ['p1', 'p2'],
        teams: { developers: [], qa: [], spectators: [] },
        gamePhase: 'lobby', tickets: [], completedTickets: [],
      } as any,
    });

    handlers.get('session:player_left')!({ playerId: 'p1', seq: 1, timestamp: Date.now() });

    expect(useGameState.getState().currentLobby!.offlinePlayerIds).toEqual(['p2']);
  });

  it('session:player_left (registerSyncedLobbyHandler): removes player from players[] and all teams[]', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);

    const lobby = {
      id: 'l1',
      hostId: 'host',
      players: [
        { id: 'p1', name: 'Alice', team: 'developers', isHost: false, avatar: 'warrior', avatarClass: 'warrior', level: 1 },
        { id: 'p2', name: 'Bob', team: 'qa', isHost: true, avatar: 'mage', avatarClass: 'mage', level: 1 },
      ],
      teams: {
        developers: [{ id: 'p1', name: 'Alice', team: 'developers', isHost: false, avatar: 'warrior', avatarClass: 'warrior', level: 1 }],
        qa: [{ id: 'p2', name: 'Bob', team: 'qa', isHost: true, avatar: 'mage', avatarClass: 'mage', level: 1 }],
        spectators: [],
      },
      gamePhase: 'lobby',
      tickets: [],
      completedTickets: [],
    } as any;
    useGameState.setState({ currentLobby: lobby });

    handlers.get('session:player_left')!({ playerId: 'p1', seq: 1, timestamp: 0 });

    const state = useGameState.getState().currentLobby!;
    expect(state.players.find((p: any) => p.id === 'p1')).toBeUndefined();
    expect(state.teams.developers.find((p: any) => p.id === 'p1')).toBeUndefined();
    expect(state.players).toHaveLength(1);
  });

  it('combat:player_damaged (registerSyncedHandler): updates hp AND fires addPendingDamage', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);

    const lobby = {
      id: 'l1',
      hostId: 'host',
      players: [],
      teams: { developers: [], qa: [], spectators: [] },
      gamePhase: 'battle',
      tickets: [],
      completedTickets: [],
      playerCombatStates: { 'warrior-1': { hp: 100, maxHp: 100, isDowned: false } },
    } as any;
    useGameState.setState({ currentLobby: lobby });

    handlers.get('combat:player_damaged')!({
      playerId: 'warrior-1',
      damage: 30,
      newHp: 70,
      seq: 1,
      timestamp: 0,
    });

    const state = useGameState.getState();
    // setLobby: hp updated
    expect(state.currentLobby!.playerCombatStates['warrior-1'].hp).toBe(70);
    // addPendingDamage: still fires (critical — not dropped by refactor)
    expect(state.pendingDamageEvents).toHaveLength(1);
    expect(state.pendingDamageEvents[0].playerId).toBe('warrior-1');
    expect(state.pendingDamageEvents[0].amount).toBe(30);
  });
});

describe('session:player_joined dedup (duplicate-player regression)', () => {
  beforeEach(() => {
    useEventSync.getState().reset();
    useGameState.setState({ currentLobby: null, currentBoss: null });
  });

  it('does not duplicate a player when session:player_joined replays for the same id', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);

    const lobby = seedLobby(seedBoss());
    useGameState.setState({ currentLobby: lobby });

    const handler = handlers.get('session:player_joined');
    expect(handler).toBeDefined();

    const payload = (seq: number) => ({
      playerId: 'p-1',
      playerName: 'Penelope',
      team: 'developers',
      avatar: 'cleric',
      seq,
      timestamp: seq,
    });

    handler!(payload(1)); // first join
    handler!(payload(2)); // replay (reconnect/refresh re-sends presence)

    const players = useGameState.getState().currentLobby!.players;
    expect(players.filter(p => p.id === 'p-1')).toHaveLength(1);
    expect(useGameState.getState().currentLobby!.teams.developers.filter(p => p.id === 'p-1')).toHaveLength(1);
  });
});

describe('sequenced events no listener sequences can\'t stall the lobby (UAT bug #8 follow-on)', () => {
  const flush = () => new Promise<void>((r) => queueMicrotask(r));

  function lobbyWithVoters(): Lobby {
    return {
      ...seedLobby(seedBoss()),
      players: [
        { id: 'p1', name: 'Mira', team: 'developers', hasSubmittedScore: false },
        { id: 'p2', name: 'Preston', team: 'qa', hasSubmittedScore: false },
      ],
    } as unknown as Lobby;
  }

  const voted = (id: string) =>
    useGameState.getState().currentLobby!.players.find((p) => p.id === id)!.hasSubmittedScore;

  beforeEach(() => {
    useEventSync.getState().reset();
    useGameState.setState({ currentLobby: null, currentBoss: null });
  });

  it('consumes the seq of an event with no listener, so the next event applies live', async () => {
    const { socket, deliver } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: lobbyWithVoters() });

    deliver('combat:player_entered_battle', { playerId: 'p2', seq: 1, timestamp: 1 });
    await flush();
    deliver('estimation:vote_cast', { playerId: 'p2', team: 'qa', hasVoted: true, seq: 2, timestamp: 2 });
    await flush();

    expect(useEventSync.getState().lastSeq).toBe(2);
    expect(voted('p2')).toBe(true);
    expect(socket.emit).not.toHaveBeenCalledWith('request_missed_events', expect.anything());
  });

  it('recovery steps over a missed event no listener sequences (the live stall)', async () => {
    const { socket, deliver } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: lobbyWithVoters() });

    // seq 1 is lost; seq 2 (a vote) arrives behind the gap and is buffered.
    deliver('estimation:vote_cast', { playerId: 'p2', team: 'qa', hasVoted: true, seq: 2, timestamp: 2 });
    await flush();
    expect(voted('p2')).toBe(false);

    // The server replays 1 (no client listener sequences it) and 2.
    deliver('system:missed_events', {
      events: [
        { event: 'class_mastery:xp_awarded', data: { playerId: 'p2', seq: 1 } },
        { event: 'estimation:vote_cast', data: { playerId: 'p2', team: 'qa', hasVoted: true, seq: 2 } },
      ],
    });
    await flush();

    expect(useEventSync.getState().lastSeq).toBe(2);
    expect(voted('p2')).toBe(true);
  });

  it('does not re-apply an event whose plain listener already ran live behind a gap', async () => {
    const { socket, handlers, deliver } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: lobbyWithVoters() });
    const plain = vi.fn();
    handlers.set('progression:xp_awarded', plain); // a listener that doesn't sequence

    // seq 1 is lost; seq 2 reaches its plain listener live.
    deliver('progression:xp_awarded', { playerId: 'p1', amount: 10, seq: 2 });
    await flush();
    expect(plain).toHaveBeenCalledTimes(1);

    deliver('system:missed_events', {
      events: [
        { event: 'estimation:vote_cast', data: { playerId: 'p1', team: 'developers', hasVoted: true, seq: 1 } },
        { event: 'progression:xp_awarded', data: { playerId: 'p1', amount: 10, seq: 2 } },
      ],
    });
    await flush();

    expect(useEventSync.getState().lastSeq).toBe(2);
    expect(voted('p1')).toBe(true);
    expect(plain).toHaveBeenCalledTimes(1);
  });
});


describe('downed state carries the revive window (UAT gap 2026-12-10)', () => {
  const T = new Date('2026-12-10T12:00:00Z').getTime();

  beforeEach(() => {
    useEventSync.getState().reset();
    vi.useFakeTimers();
    vi.setSystemTime(T);
    useGameState.setState({
      currentLobby: {
        id: 'l1',
        players: [],
        playerCombatStates: { p2: { hp: 50, maxHp: 100, isDowned: false } },
      } as any,
      revivalSessions: {},
      pendingDamageEvents: [],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const state = () => useGameState.getState().currentLobby!.playerCombatStates.p2;

  it('combat:player_downed stores reviveEndsAt from countdownSeconds', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    handlers.get('combat:player_downed')!({ playerId: 'p2', countdownSeconds: 10, seq: 1, timestamp: 0 });
    expect(state().isDowned).toBe(true);
    expect(state().reviveEndsAt).toBe(T + 10000);
  });

  it('combat:player_joined_fight gives the joiner full HP and leaves the others alone', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    handlers.get('combat:player_downed')!({ playerId: 'p2', countdownSeconds: 10, seq: 1, timestamp: 0 });
    handlers.get('combat:player_joined_fight')!({ playerId: 'late', hp: 100, maxHp: 100, seq: 2, timestamp: 0 });
    expect(useGameState.getState().currentLobby!.playerCombatStates.late).toEqual({ hp: 100, maxHp: 100, isDowned: false });
    expect(state().isDowned).toBe(true);
  });

  it('combat:player_revived clears reviveEndsAt', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    handlers.get('combat:player_downed')!({ playerId: 'p2', countdownSeconds: 10, seq: 1, timestamp: 0 });
    handlers.get('combat:player_revived')!({ playerId: 'p2', reviverId: 'p3', newHp: 40, seq: 2, timestamp: 0 });
    expect(state().isDowned).toBe(false);
    expect(state().reviveEndsAt).toBeUndefined();
  });

  it('combat:player_healed above 0 hp clears reviveEndsAt', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    handlers.get('combat:player_downed')!({ playerId: 'p2', countdownSeconds: 10, seq: 1, timestamp: 0 });
    handlers.get('combat:player_healed')!({ playerId: 'p2', healerId: 'p3', healAmount: 30, newHp: 30, seq: 2, timestamp: 0 });
    expect(state().isDowned).toBe(false);
    expect(state().reviveEndsAt).toBeUndefined();
  });
});

// v6.0 audit INT-5: stats:session_summary arrives with the victory / game_over
// phase change, before those screens mount. The store must hold it.
describe('stats:session_summary is kept for screens that mount later', () => {
  const summary = {
    totalVotes: 3, consensusCount: 2, averageVotingSpeedMs: 0, totalDamageDealt: 120,
    bossesDefeated: 1, revives: 0, deaths: 0, itemsUsed: 1,
  };

  beforeEach(() => {
    useEventSync.getState().reset();
    useGameState.setState({ currentLobby: seedLobby(seedBoss()), sessionSummaries: null });
  });

  it('stores the summaries by playerId', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    handlers.get('stats:session_summary')!({ summaries: { p1: summary }, seq: 1, timestamp: 0 });
    expect(useGameState.getState().sessionSummaries).toEqual({ p1: summary });
  });

  it('clears them when the game restarts to the lobby, not on the next level', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    handlers.get('stats:session_summary')!({ summaries: { p1: summary }, seq: 1, timestamp: 0 });

    handlers.get('session:game_reset')!({ lobby: { ...seedLobby(seedBoss()), gamePhase: 'battle' }, seq: 2, timestamp: 0 });
    expect(useGameState.getState().sessionSummaries).toEqual({ p1: summary });

    handlers.get('session:game_reset')!({ lobby: { ...seedLobby(seedBoss()), gamePhase: 'lobby' }, seq: 3, timestamp: 0 });
    expect(useGameState.getState().sessionSummaries).toBeNull();
  });

  it('is torn down with the other synced handlers', () => {
    const { socket } = makeMockSocket();
    setupEventHandlers(socket);
    teardownEventHandlers(socket);
    expect(socket.off).toHaveBeenCalledWith('stats:session_summary');
  });

  it('stores the most-hit title, or null without one', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    const throwTitle = { names: ['Sam'], count: 14 };
    handlers.get('stats:session_summary')!({ summaries: { p1: summary }, throwTitle, seq: 1, timestamp: 0 });
    expect(useGameState.getState().throwTitle).toEqual(throwTitle);

    handlers.get('stats:session_summary')!({ summaries: { p1: summary }, seq: 2, timestamp: 0 });
    expect(useGameState.getState().throwTitle).toBeNull();
  });

  it('clears the title with the summaries, on a restart and on clearAll', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    const throwTitle = { names: ['Sam', 'Ana'], count: 9 };
    handlers.get('stats:session_summary')!({ summaries: { p1: summary }, throwTitle, seq: 1, timestamp: 0 });

    handlers.get('session:game_reset')!({ lobby: { ...seedLobby(seedBoss()), gamePhase: 'battle' }, seq: 2, timestamp: 0 });
    expect(useGameState.getState().throwTitle).toEqual(throwTitle);
    handlers.get('session:game_reset')!({ lobby: { ...seedLobby(seedBoss()), gamePhase: 'lobby' }, seq: 3, timestamp: 0 });
    expect(useGameState.getState().throwTitle).toBeNull();

    useGameState.getState().setSessionSummaries({ p1: summary }, throwTitle);
    useGameState.getState().clearAll();
    expect(useGameState.getState().throwTitle).toBeNull();
  });
});

describe('Phase 53-08: timer re-arm and D-19 vote clear', () => {
  beforeEach(() => {
    useEventSync.getState().reset();
    useGameState.setState({ currentLobby: null, currentBoss: null, currentPlayer: null });
  });

  function seedVoter(gamePhase: string): Lobby {
    const d1 = { id: 'd1', name: 'Dev1', team: 'developers', isHost: false, avatar: 'warrior', avatarClass: 'warrior', hasSubmittedScore: true, currentScore: 5, level: 1 };
    return {
      id: 'lobby-1',
      hostId: 'host',
      players: [d1],
      teams: { developers: [d1], qa: [], spectators: [] },
      gamePhase,
      tickets: [],
      completedTickets: [],
    } as unknown as Lobby;
  }

  it('estimation:timer_updated sets currentLobby.currentTimer', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: seedVoter('battle') });
    const timer = { startedAt: 1000, durationMs: 60000, isActive: true };

    handlers.get('estimation:timer_updated')!({ currentTimer: timer, seq: 1, timestamp: 0 });

    expect(useGameState.getState().currentLobby!.currentTimer).toEqual(timer);
  });

  it('estimation:timer_updated with null clears currentTimer', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({
      currentLobby: { ...seedVoter('battle'), currentTimer: { startedAt: 1, durationMs: 2, isActive: true } } as Lobby,
    });

    handlers.get('estimation:timer_updated')!({ currentTimer: null, seq: 1, timestamp: 0 });

    expect(useGameState.getState().currentLobby!.currentTimer).toBeUndefined();
  });

  it('estimation:timer_updated arriving out of order is buffered until the gap fills', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: seedVoter('battle') });
    const timer = { startedAt: 5, durationMs: 60000, isActive: true };

    handlers.get('estimation:timer_updated')!({ currentTimer: timer, seq: 2, timestamp: 0 });
    expect(useGameState.getState().currentLobby!.currentTimer).toBeUndefined();

    handlers.get('session:phase_changed')!({ lobbyId: 'lobby-1', oldPhase: 'battle', newPhase: 'battle', seq: 1, timestamp: 0 });
    expect(useGameState.getState().currentLobby!.currentTimer).toEqual(timer);
  });

  it('session:team_changed to spectators during battle clears the vote everywhere', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    const lobby = seedVoter('battle');
    useGameState.setState({ currentLobby: lobby, currentPlayer: lobby.players[0] });

    handlers.get('session:team_changed')!({ playerId: 'd1', oldTeam: 'developers', newTeam: 'spectators', seq: 1, timestamp: 0 });

    const next = useGameState.getState().currentLobby!;
    const inPlayers = next.players.find(p => p.id === 'd1')!;
    const inSpectators = next.teams.spectators.find(p => p.id === 'd1')!;
    expect(inPlayers.hasSubmittedScore).toBe(false);
    expect(inPlayers.currentScore).toBeUndefined();
    expect(inSpectators.hasSubmittedScore).toBe(false);
    expect(inSpectators.currentScore).toBeUndefined();
    const me = useGameState.getState().currentPlayer!;
    expect(me.hasSubmittedScore).toBe(false);
    expect(me.currentScore).toBeUndefined();
  });

  it('session:team_changed to spectators during discussion keeps the vote fields', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: seedVoter('discussion') });

    handlers.get('session:team_changed')!({ playerId: 'd1', oldTeam: 'developers', newTeam: 'spectators', seq: 1, timestamp: 0 });

    const p = useGameState.getState().currentLobby!.players.find(p => p.id === 'd1')!;
    expect(p.hasSubmittedScore).toBe(true);
    expect(p.currentScore).toBe(5);
  });
});

describe('Phase 54 effect events', () => {
  beforeEach(() => {
    useEventSync.getState().reset();
    teardownSyncedHandlers({ off: () => {} } as any);
    useGameState.setState({
      currentLobby: seedLobby(seedBoss()),
      currentBoss: null,
      currentPlayer: { id: 'cleric-2' } as any,
      dodges: {},
      bossCrit: null,
      activeEffects: {},
    });
  });

  it('records a boss crit for a viewer who is not the attacker and still mirrors HP', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentBoss: seedBoss() });

    handlers.get('combat:boss_damaged')!({ playerId: 'ranger-1', damage: 40, newHp: 960, isCrit: true, seq: 1, timestamp: 0 });

    const state = useGameState.getState();
    expect(state.bossCrit).toEqual({ id: 'crit-ranger-1-1', amount: 40 });
    expect(state.currentBoss!.currentHealth).toBe(960);
  });

  it('leaves bossCrit alone when isCrit is absent', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentBoss: seedBoss() });

    handlers.get('combat:boss_damaged')!({ playerId: 'ranger-1', damage: 40, newHp: 960, seq: 1, timestamp: 0 });

    expect(useGameState.getState().bossCrit).toBeNull();
  });

  it('floats the real damage for your own hit, and not for other players', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentBoss: seedBoss(), currentPlayer: { id: 'ranger-1' } as any, attackAnimations: [] });

    handlers.get('combat:boss_damaged')!({ playerId: 'wizard-2', damage: 12, newHp: 988, seq: 1, timestamp: 0 });
    expect(useGameState.getState().attackAnimations).toHaveLength(0);

    handlers.get('combat:boss_damaged')!({ playerId: 'ranger-1', damage: 33, newHp: 955, seq: 2, timestamp: 0 });
    expect(useGameState.getState().attackAnimations).toEqual([
      expect.objectContaining({ id: 'hit-ranger-1-2', damage: 33, kind: 'boss_hit', isCrit: false }),
    ]);
  });

  it('records a dodge popup for the dodging player', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);

    handlers.get('combat:player_dodged')!({ playerId: 'rogue-1', seq: 1, timestamp: 0 });

    expect(useGameState.getState().dodges['rogue-1']).toEqual({ id: 'dodge-rogue-1-1' });
  });

  it('applies and expires player and boss effects', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);

    handlers.get('combat:effect_applied')!({
      targetKind: 'player', playerId: 'ranger-1', effectType: 'crit_boost',
      value: 20, remainingMs: 10000, durationMs: 10000, seq: 1, timestamp: 0,
    });
    handlers.get('combat:effect_applied')!({
      targetKind: 'boss', effectType: 'attack_slow',
      value: 30, remainingMs: 5000, durationMs: 8000, seq: 2, timestamp: 0,
    });

    let fx = useGameState.getState().activeEffects;
    expect(fx['ranger-1']).toHaveLength(1);
    expect(fx['ranger-1'][0].effectType).toBe('crit_boost');
    expect(fx.boss[0].effectType).toBe('attack_slow');

    handlers.get('combat:effect_expired')!({
      targetKind: 'player', playerId: 'ranger-1', effectType: 'crit_boost', seq: 3, timestamp: 0,
    });
    fx = useGameState.getState().activeEffects;
    expect(fx['ranger-1'] ?? []).toHaveLength(0);
    expect(fx.boss).toHaveLength(1);
  });

  it('hydrates from the unsequenced snapshot and tears the listener down', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.getState().applyEffect('stale', { effectType: 'dodge', value: 1, durationMs: 1000, remainingMs: 500 });

    handlers.get('combat:effects_snapshot')!({
      effects: [
        { targetKind: 'player', playerId: 'p2', effectType: 'shield', value: 20, remainingMs: 2000, durationMs: 5000 },
      ],
    });

    const fx = useGameState.getState().activeEffects;
    expect(Object.keys(fx)).toEqual(['p2']);

    const off = { off: vi.fn(), offAny: vi.fn() } as any;
    teardownEventHandlers(off);
    expect(off.off).toHaveBeenCalledWith('combat:effects_snapshot');
  });
});

// Review WR-01: the sequence gate drops duplicate and stale events instead of
// re-applying them, without breaking the paths that legitimately reset seq.
describe('sequence gate: duplicates and stale events are not applied', () => {
  const baseLobby = () => ({
    id: 'l', hostId: 'h', players: [],
    teams: { developers: [], qa: [], spectators: [] },
    gamePhase: 'lobby', tickets: [], completedTickets: [],
  }) as any;

  beforeEach(() => {
    useEventSync.getState().reset();
    useGameState.setState({ currentLobby: null, currentBoss: null, sessionSummaries: null });
    teardownSyncedHandlers({ off: () => {} } as any);
  });

  it('a stale co_hosts_changed / player_connection_changed cannot roll back newer state', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: baseLobby() });
    handlers.get('session:co_hosts_changed')!({ coHostIds: ['a'], changedPlayerId: 'a', added: true, seq: 1, timestamp: 0 });
    handlers.get('session:co_hosts_changed')!({ coHostIds: ['a', 'b'], changedPlayerId: 'b', added: true, seq: 2, timestamp: 0 });
    handlers.get('session:player_connection_changed')!({ playerId: 'a', connected: false, seq: 3, timestamp: 0 });
    handlers.get('session:player_connection_changed')!({ playerId: 'a', connected: true, seq: 4, timestamp: 0 });

    // Old events delivered again
    handlers.get('session:co_hosts_changed')!({ coHostIds: ['a'], changedPlayerId: 'a', added: true, seq: 1, timestamp: 0 });
    handlers.get('session:player_connection_changed')!({ playerId: 'a', connected: false, seq: 3, timestamp: 0 });

    expect(useGameState.getState().currentLobby!.coHostIds).toEqual(['a', 'b']);
    expect(useGameState.getState().currentLobby!.offlinePlayerIds).toEqual([]);
    expect(socket.emit).not.toHaveBeenCalledWith('request_missed_events', expect.anything());
  });

  it('stats:session_summary re-sent with the full_state seq after a reload still applies', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    const summary = { totalVotes: 1, consensusCount: 1, averageVotingSpeedMs: 0, totalDamageDealt: 5, bossesDefeated: 1, revives: 0, deaths: 0, itemsUsed: 0 };
    handlers.get('system:full_state')!({ lobby: { ...baseLobby(), gamePhase: 'victory' }, seq: 12, timestamp: 0 });
    handlers.get('stats:session_summary')!({ summaries: { p1: summary }, seq: 12, timestamp: 0 });
    expect(useGameState.getState().sessionSummaries).toEqual({ p1: summary });
  });

  it('creating a lobby resets the gate, so the new lobby\'s low seqs apply', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    // Previous lobby left the gate at seq 50.
    handlers.get('system:full_state')!({ lobby: baseLobby(), seq: 50, timestamp: 0 });
    expect(useEventSync.getState().lastSeq).toBe(50);

    const created = { ...baseLobby(), id: 'NEW' };
    handlers.get('lobby_created')!({ lobby: created, inviteLink: 'x' });
    useGameState.setState({ currentLobby: created });
    handlers.get('session:co_hosts_changed')!({ coHostIds: ['z'], changedPlayerId: 'z', added: true, seq: 1, timestamp: 0 });
    expect(useGameState.getState().currentLobby!.coHostIds).toEqual(['z']);
    expect(useEventSync.getState().lastSeq).toBe(1);
  });

  it('a new host starts at the number lobby_created names, so the first pick needs no resend', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    const me = { id: 'h', name: 'H', team: 'developers', avatar: 'warrior', hasSelectedAvatar: false };
    const created = { ...baseLobby(), id: 'NEW', players: [me] };
    handlers.get('lobby_created')!({ lobby: created, inviteLink: 'x', seq: 1 });
    useGameState.setState({ currentLobby: created as never, currentPlayer: me as never });
    handlers.get('session:avatar_selected')!({ playerId: 'h', avatar: 'wizard', seq: 2, timestamp: 0 });
    expect(useGameState.getState().currentPlayer).toMatchObject({ avatar: 'wizard', hasSelectedAvatar: true });
    expect(socket.emit).not.toHaveBeenCalledWith('request_missed_events', expect.anything());
  });

  it('teardown removes only its own lobby_created listener', () => {
    const { socket } = makeMockSocket();
    setupEventHandlers(socket);
    const registered = (socket.on as ReturnType<typeof vi.fn>).mock.calls.find((c) => c[0] === 'lobby_created')![1];
    teardownEventHandlers(socket);
    expect(socket.off).toHaveBeenCalledWith('lobby_created', registered);
    expect(socket.off).not.toHaveBeenCalledWith('lobby_created');
  });
});

describe('WR-01: estimation:discussion_status', () => {
  beforeEach(() => {
    useEventSync.getState().reset();
    useGameState.setState({ currentLobby: null, currentBoss: null, currentPlayer: null });
  });

  it('stores the published statuses on the lobby and ignores a duplicate seq', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    const lobby = { id: 'lobby-1', hostId: 'h', players: [], teams: { developers: [], qa: [], spectators: [] }, gamePhase: 'discussion', tickets: [], completedTickets: [] } as unknown as Lobby;
    useGameState.setState({ currentLobby: lobby });
    const teamStatuses = {
      developers: { status: 'agreed', value: 5, votedValues: [5] },
      qa: { status: 'absent', votedValues: [] },
    };
    const h = handlers.get('estimation:discussion_status')!;
    h({ ticketId: 't1', teamStatuses, voterIds: ['p1'], seq: 1, timestamp: 0 });
    const after = useGameState.getState().currentLobby!;
    expect(after.discussionStatus).toEqual({ ticketId: 't1', teamStatuses, voterIds: ['p1'] });
    expect(after.id).toBe('lobby-1');
    expect(after.gamePhase).toBe('discussion');

    h({ ticketId: 't2', teamStatuses, seq: 1, timestamp: 0 });
    expect(useGameState.getState().currentLobby!.discussionStatus!.ticketId).toBe('t1');
  });
});

describe('Phase 56-05: gameMode merge and local Ready sync', () => {
  const player = (id: string, isReady: boolean) => ({ id, name: id, isReady }) as unknown as Lobby['players'][number];
  const mk = () => ({
    id: 'lobby-1', hostId: 'h', gameMode: 'battle',
    players: [player('me', true), player('other', true)],
    teams: { developers: [], qa: [], spectators: [] }, gamePhase: 'lobby', tickets: [], completedTickets: [],
  }) as unknown as Lobby;

  beforeEach(() => {
    useEventSync.getState().reset();
    useGameState.setState({ currentLobby: null, currentBoss: null, currentPlayer: null });
  });

  it('settings_updated merges gameMode without leaking changedByName', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: mk() });
    handlers.get('session:settings_updated')!({ gameMode: 'simple', changedByName: 'Ana', seq: 1, timestamp: 0 });
    const lobby = useGameState.getState().currentLobby!;
    expect(lobby.gameMode).toBe('simple');
    expect('changedByName' in lobby).toBe(false);
  });

  it('settings_updated saves the preset for a mode this client requested, even after a timeout (WR-02)', async () => {
    const { LobbySettingsStorage } = await import('../utils/lobbySettingsStorage');
    const { requestGameMode, resetGameModeRequest } = await import('../utils/gameModeRequest');
    const spy = vi.spyOn(LobbySettingsStorage, 'updateGameMode').mockImplementation(() => {});
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: mk(), currentPlayer: player('me', true) });
    // Request, then clear pending as the timeout does; the confirmation arrives late.
    requestGameMode('simple', () => {});
    useGameState.getState().setPendingGameMode(null);
    handlers.get('session:settings_updated')!({ gameMode: 'simple', changedByName: 'me', seq: 1, timestamp: 0 });
    expect(spy).toHaveBeenCalledWith('simple');
    resetGameModeRequest();
    spy.mockRestore();
  });

  it('settings_updated without gameMode leaves it untouched', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: mk() });
    handlers.get('session:settings_updated')!({ estimationSettings: { scaleType: 'doubling', autoAdvance: false }, seq: 1, timestamp: 0 });
    expect(useGameState.getState().currentLobby!.gameMode).toBe('battle');
  });

  it('player_ready_changed for the local player updates currentPlayer too', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: mk(), currentPlayer: player('me', true) });
    handlers.get('session:player_ready_changed')!({ playerId: 'me', isReady: false, seq: 1, timestamp: 0 });
    const st = useGameState.getState();
    expect(st.currentPlayer!.isReady).toBe(false);
    expect(st.currentLobby!.players.find(p => p.id === 'me')!.isReady).toBe(false);
  });

  it('player_ready_changed for another player keeps currentPlayer reference', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    const me = player('me', true);
    useGameState.setState({ currentLobby: mk(), currentPlayer: me });
    handlers.get('session:player_ready_changed')!({ playerId: 'other', isReady: false, seq: 1, timestamp: 0 });
    const st = useGameState.getState();
    expect(st.currentPlayer).toBe(me);
    expect(st.currentLobby!.players.find(p => p.id === 'other')!.isReady).toBe(false);
  });

  it('player_ready_changed with no lobby does not throw', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    expect(() => handlers.get('session:player_ready_changed')!({ playerId: 'me', isReady: false, seq: 1, timestamp: 0 })).not.toThrow();
  });
});

describe('Phase 57-06: seats, Simple vote clear, reveal countdown and reason', () => {
  beforeEach(() => {
    useEventSync.getState().reset();
    useGameState.setState({ currentLobby: null, currentBoss: null, currentPlayer: null });
  });

  function seedSimple(gamePhase: string, gameMode: 'simple' | 'battle' = 'simple'): Lobby {
    const p1 = { id: 'p1', name: 'P1', team: 'developers', isHost: false, avatar: 'warrior', avatarClass: 'warrior', hasSubmittedScore: true, currentScore: 5, level: 1 };
    return {
      id: 'lobby-1', hostId: 'host', gameMode,
      players: [p1],
      teams: { developers: [p1], qa: [], spectators: [] },
      gamePhase, tickets: [], completedTickets: [],
    } as unknown as Lobby;
  }

  it('session:player_joined copies seatIndex into players and teams', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: seedSimple('lobby') });
    handlers.get('session:player_joined')!({ playerId: 'p2', playerName: 'P2', team: 'qa', seatIndex: 1, seq: 1, timestamp: 0 });
    const lobby = useGameState.getState().currentLobby!;
    expect(lobby.players.find(p => p.id === 'p2')!.seatIndex).toBe(1);
    expect(lobby.teams.qa.find(p => p.id === 'p2')!.seatIndex).toBe(1);
  });

  it('session:team_changed applies seatIndex and moves the player between teams', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: seedSimple('lobby') });
    handlers.get('session:team_changed')!({ playerId: 'p1', oldTeam: 'developers', newTeam: 'qa', seatIndex: 0, seq: 1, timestamp: 0 });
    const lobby = useGameState.getState().currentLobby!;
    expect(lobby.players[0].team).toBe('qa');
    expect(lobby.players[0].seatIndex).toBe(0);
    expect(lobby.teams.qa[0].seatIndex).toBe(0);
    expect(lobby.teams.developers).toHaveLength(0);
  });

  it('Simple battle: any team change clears the vote everywhere', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    const lobby = seedSimple('battle');
    useGameState.setState({ currentLobby: lobby, currentPlayer: lobby.players[0] });
    handlers.get('session:team_changed')!({ playerId: 'p1', oldTeam: 'developers', newTeam: 'qa', seq: 1, timestamp: 0 });
    const next = useGameState.getState().currentLobby!;
    expect(next.players[0].hasSubmittedScore).toBe(false);
    expect(next.players[0].currentScore).toBeUndefined();
    expect(next.teams.qa[0].hasSubmittedScore).toBe(false);
    expect(useGameState.getState().currentPlayer!.hasSubmittedScore).toBe(false);
  });

  it('Battle lobby: developers to qa keeps the vote; to spectators clears it', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: seedSimple('battle', 'battle') });
    handlers.get('session:team_changed')!({ playerId: 'p1', oldTeam: 'developers', newTeam: 'qa', seq: 1, timestamp: 0 });
    expect(useGameState.getState().currentLobby!.players[0].hasSubmittedScore).toBe(true);
    handlers.get('session:team_changed')!({ playerId: 'p1', oldTeam: 'qa', newTeam: 'spectators', seq: 2, timestamp: 0 });
    expect(useGameState.getState().currentLobby!.players[0].hasSubmittedScore).toBe(false);
  });

  it('Simple discussion: team change keeps the vote', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: seedSimple('discussion') });
    handlers.get('session:team_changed')!({ playerId: 'p1', oldTeam: 'developers', newTeam: 'qa', seq: 1, timestamp: 0 });
    const p = useGameState.getState().currentLobby!.players[0];
    expect(p.hasSubmittedScore).toBe(true);
    expect(p.currentScore).toBe(5);
  });

  it('estimation:reveal_countdown sets and clears lobby.revealCountdown', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: seedSimple('battle') });
    const now = Date.now();
    handlers.get('estimation:reveal_countdown')!({ remainingMs: 3000, seq: 1, timestamp: 0 });
    const cd = useGameState.getState().currentLobby!.revealCountdown!;
    expect(cd.durationMs).toBe(3000);
    expect(Math.abs(cd.startedAt - now)).toBeLessThan(1000);
    handlers.get('estimation:reveal_countdown')!({ remainingMs: null, seq: 2, timestamp: 0 });
    expect(useGameState.getState().currentLobby!.revealCountdown).toBeUndefined();
  });

  it('estimation:votes_revealed stores the reveal reason', () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useGameState.setState({ currentLobby: seedSimple('battle') });
    handlers.get('estimation:votes_revealed')!({ votes: { p1: 5 }, team: 'developers', reason: 'timeout', seq: 1, timestamp: 0 });
    expect(useGameState.getState().currentLobby!.revealReason).toBe('timeout');
  });
});

describe('Phase 58: throw events go to the throw store, unsequenced', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("passes 'simple:item_thrown' to receiveThrown", () => {
    const receiveThrown = vi.spyOn(useThrowStore.getState(), 'receiveThrown').mockImplementation(() => {});
    const { socket, deliver } = makeMockSocket();
    setupEventHandlers(socket);
    const data = { throwId: 't1', fromId: 'a', targetId: 'b', throwableId: 'pie', outcome: 'hit' };
    deliver('simple:item_thrown', data);
    expect(receiveThrown).toHaveBeenCalledWith(data);
  });

  it("passes 'simple:throw_missed' to receiveMissed", () => {
    const receiveMissed = vi.spyOn(useThrowStore.getState(), 'receiveMissed').mockImplementation(() => {});
    const { socket, deliver } = makeMockSocket();
    setupEventHandlers(socket);
    const data = { targetId: 'b', throwableId: 'mug' };
    deliver('simple:throw_missed', data);
    expect(receiveMissed).toHaveBeenCalledWith(data);
  });

  it('removes both listeners on teardown', () => {
    const { socket } = makeMockSocket();
    setupEventHandlers(socket);
    teardownEventHandlers(socket);
    expect(socket.off).toHaveBeenCalledWith('simple:item_thrown');
    expect(socket.off).toHaveBeenCalledWith('simple:throw_missed');
  });
});

describe('Phase 59 special warnings and debuff popups', () => {
  let handlers: Map<string, Handler>;
  let socket: any;
  let seq: number;

  /** Deliver one sequenced event through the real handler. */
  const send = (event: string, data: Record<string, unknown> = {}) =>
    handlers.get(event)!({ ...data, seq: ++seq, timestamp: 0 });

  const silence = (over: Record<string, unknown> = {}) =>
    send('combat:boss_telegraph', {
      kind: 'silence',
      message: 'Silence',
      delayMs: 2000,
      targetIds: ['p1', 'p2'],
      effectDurationMs: 5000,
      bossType: 'meeting-lich',
      ...over,
    });

  const ordinary = (delayMs = 300) =>
    send('combat:boss_telegraph', { message: 'Chomp', delayMs, targetId: 'p1', visualEffect: 'shake' });

  const warning = () => useGameState.getState().specialWarning;

  beforeEach(() => {
    vi.useFakeTimers();
    useEventSync.getState().reset();
    useGameState.getState().clearAll();
    useGameState.setState({ currentLobby: seedLobby(seedBoss()) });
    ({ socket, handlers } = makeMockSocket());
    setupEventHandlers(socket);
    seq = 0;
  });

  afterEach(() => {
    teardownEventHandlers(socket);
    useGameState.getState().clearAll();
    vi.useRealTimers();
  });

  it('stores the warning, and not in telegraph', () => {
    silence();
    expect(warning()).toEqual({
      id: 'warning-1',
      kind: 'silence',
      targetIds: ['p1', 'p2'],
      percent: 0,
      effectDurationMs: 5000,
      bossType: 'meeting-lich',
    });
    expect(useGameState.getState().telegraph).toBeNull();
  });

  it('carries the drain percent and falls back to targetId', () => {
    silence({ kind: 'drain', targetIds: undefined, targetId: 'p9', effectPercent: 30 });
    expect(warning()).toMatchObject({ kind: 'drain', targetIds: ['p9'], percent: 30 });
  });

  it('keeps the warning unchanged for its full length through an ordinary attack', () => {
    silence();
    const before = warning();

    vi.advanceTimersByTime(1000);
    ordinary();
    expect(warning()).toBe(before);

    // The ordinary attack's own clear timer (delayMs + 500) runs.
    vi.advanceTimersByTime(800);
    expect(useGameState.getState().telegraph).toBeNull();
    expect(warning()).toBe(before);

    vi.advanceTimersByTime(199);
    expect(warning()).toBe(before);
    vi.advanceTimersByTime(1);
    expect(warning()).toBeNull();
  });

  it("does not let a replaced warning's timer remove the newer one", () => {
    silence();
    vi.advanceTimersByTime(1500);
    silence({ kind: 'drain', effectPercent: 25 });

    vi.advanceTimersByTime(500);
    expect(warning()).toMatchObject({ id: 'warning-2', kind: 'drain' });
    vi.advanceTimersByTime(1500);
    expect(warning()).toBeNull();
  });

  it('clears only the warning whose id is given', () => {
    silence();
    useGameState.getState().clearSpecialWarning('warning-0');
    expect(warning()).not.toBeNull();
    useGameState.getState().clearSpecialWarning('warning-1');
    expect(warning()).toBeNull();
  });

  it.each([
    ['boss defeat', 'combat:boss_defeated', {}],
    ['reveal', 'estimation:votes_revealed', { votes: {}, team: 'developers' }],
    ['a phase change', 'session:phase_changed', { oldPhase: 'battle', newPhase: 'discussion' }],
  ])('is cleared at once on %s, leaving no timer', (_name, event, data) => {
    silence();
    send(event, data);
    expect(warning()).toBeNull();
    // The reveal arms no timer of its own here, and the warning's is gone.
    expect(vi.getTimerCount()).toBe(0);
  });

  it('leaves no timer behind after teardown or a store reset', () => {
    silence();
    teardownEventHandlers(socket);
    expect(warning()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);

    useGameState.getState().setSpecialWarning(
      { id: 'w', kind: 'phase_out', targetIds: [], percent: 0, effectDurationMs: 3000, bossType: 'heisenbug' },
      2000,
    );
    useGameState.getState().clearAll();
    expect(warning()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  const applied = (effectType: string, playerId: string) =>
    send('combat:effect_applied', {
      targetKind: 'player', playerId, effectType, value: 25, remainingMs: 5000, durationMs: 5000,
    });

  it('shows a popup for the player who is silenced or drained', () => {
    applied('silenced', 'p1');
    applied('drained', 'p2');
    expect(useGameState.getState().debuffPopups).toEqual({
      p1: { id: 'silenced-p1-1', type: 'silenced' },
      p2: { id: 'drained-p2-2', type: 'drained' },
    });
  });

  it('shows no debuff popup for a buff or a boss effect', () => {
    applied('crit_boost', 'p1');
    send('combat:effect_applied', {
      targetKind: 'boss', effectType: 'phased_out', value: 0, remainingMs: 3000, durationMs: 3000,
    });
    expect(useGameState.getState().debuffPopups).toEqual({});
  });

  it('restores icons from the reconnect snapshot without a popup, and clearAll drops popups', () => {
    handlers.get('combat:effects_snapshot')!({
      effects: [
        { targetKind: 'player', playerId: 'p1', effectType: 'silenced', value: 0, remainingMs: 2000, durationMs: 5000 },
      ],
    });
    expect(useGameState.getState().activeEffects.p1).toHaveLength(1);
    expect(useGameState.getState().debuffPopups).toEqual({});

    applied('drained', 'p1');
    useGameState.getState().clearAll();
    expect(useGameState.getState().debuffPopups).toEqual({});
  });
});

describe('Phase 59 attack misses', () => {
  let handlers: Map<string, Handler>;
  let socket: any;

  beforeEach(() => {
    vi.useFakeTimers();
    useEventSync.getState().reset();
    useGameState.getState().clearAll();
    const boss = seedBoss();
    useGameState.setState({
      currentLobby: seedLobby(boss),
      currentBoss: boss,
      currentPlayer: { id: 'ranger-1' } as any,
    });
    ({ socket, handlers } = makeMockSocket());
    setupEventHandlers(socket);
  });

  afterEach(() => {
    teardownEventHandlers(socket);
    vi.runOnlyPendingTimers();
    useGameState.getState().clearAll();
    vi.useRealTimers();
  });

  const miss = (playerId: string, seq: number) =>
    handlers.get('combat:attack_missed')!({ playerId, seq, timestamp: 0 });
  const animations = () => useGameState.getState().attackAnimations;

  it("adds a 'boss_miss' animation with no damage for your own miss", () => {
    miss('ranger-1', 1);
    expect(animations()).toEqual([
      expect.objectContaining({ id: 'miss-ranger-1-1', playerId: 'ranger-1', damage: 0, kind: 'boss_miss' }),
    ]);
  });

  it("adds nothing for another player's miss", () => {
    miss('wizard-2', 1);
    expect(animations()).toEqual([]);
  });

  it("changes neither boss HP nor your earlier 'boss_hit' animation", () => {
    handlers.get('combat:boss_damaged')!({ playerId: 'ranger-1', damage: 33, newHp: 67, seq: 1, timestamp: 0 });
    const hit = animations()[0];

    miss('ranger-1', 2);

    const state = useGameState.getState();
    expect(state.currentBoss!.currentHealth).toBe(67);
    expect(state.currentLobby!.boss!.currentHealth).toBe(67);
    expect(animations().filter((a) => a.kind === 'boss_hit')).toEqual([hit]);
  });

  it('removes the combat:attack_missed listener on teardown', () => {
    teardownEventHandlers(socket);
    expect(socket.off).toHaveBeenCalledWith('combat:attack_missed');
  });
});

describe('team attack countdown across phases', () => {
  const countdown = { active: true, remainingSeconds: 8, multiplier: 2.7 };
  const enter = (oldPhase: string, newPhase: string) => {
    useEventSync.getState().reset();
    useGameState.setState({ currentLobby: null, currentBoss: null, currentPlayer: null, countdown });
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    handlers.get('session:phase_changed')!({ oldPhase, newPhase, seq: 1, timestamp: 0 });
    return useGameState.getState().countdown;
  };

  it.each(['next_level', 'victory', 'game_over', 'battle', 'lobby'])('is cleared on %s', (newPhase) => {
    expect(enter('discussion', newPhase)).toBeNull();
  });

  it.each(['reveal', 'discussion'])('keeps running into %s', (newPhase) => {
    expect(enter('battle', newPhase)).toEqual(countdown);
  });
});

describe('Phase 60: item:inventory', () => {
  beforeEach(() => {
    useItemStore.getState().resetInventory();
    useGameState.setState({ currentPlayer: { id: 'me' } as Player });
  });

  it("replaces your counts and ignores another player's", () => {
    const { socket, handlers } = makeMockSocket();
    setupEventHandlers(socket);
    useItemStore.setState({ inventory: new Map([['bomb', 2]]) });

    handlers.get('item:inventory')!({ playerId: 'mate', counts: { shield: 1 } });
    expect([...useItemStore.getState().inventory]).toEqual([['bomb', 2]]);

    handlers.get('item:inventory')!({ playerId: 'me', counts: { shield: 1 } });
    expect([...useItemStore.getState().inventory]).toEqual([['shield', 1]]);
  });

  it('is removed on teardown', () => {
    const { socket } = makeMockSocket();
    setupEventHandlers(socket);
    teardownEventHandlers(socket);
    expect(socket.off).toHaveBeenCalledWith('item:inventory');
  });
});

describe('Phase 60: cooldowns sent again on rejoin', () => {
  const T0 = 1_000_000;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    useAbilities.setState({ cooldowns: new Map(), pendingAbility: null });
    useEventSync.setState({ lastSeq: 7, pendingEvents: new Map(), isRecovering: false });
    useGameState.setState({ currentPlayer: { id: 'me' } as Player });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const resend = (playerId: string, durationMs: number, seq = 7) => ({
    playerId, abilityId: 'artificer_weak_point', durationMs, expiresAt: T0 + 12_000, seq, timestamp: T0,
  });

  it('stores your own before the battle screen has mounted, without opening a gap', () => {
    const { socket, deliver } = makeMockSocket();
    setupEventHandlers(socket);

    deliver('ability:cooldown_started', resend('mate', 12_000));
    expect(useAbilities.getState().cooldowns.size).toBe(0);

    deliver('ability:cooldown_started', resend('me', 12_000));
    expect(useAbilities.getState().getRemainingMs('artificer_weak_point')).toBe(12_000);
    expect(useEventSync.getState().lastSeq).toBe(7);
    expect(socket.emit).not.toHaveBeenCalled();
  });

  it('leaves a cooldown it already has where it was', () => {
    const { socket, deliver } = makeMockSocket();
    setupEventHandlers(socket);
    useAbilities.getState().startCooldown('artificer_weak_point', 20_000, T0 + 12_000);
    vi.setSystemTime(T0 + 5_000);

    deliver('ability:cooldown_started', resend('me', 7_000));

    expect(useAbilities.getState().cooldowns.get('artificer_weak_point')).toMatchObject({
      startedAt: T0,
      durationMs: 20_000,
    });
  });
});
