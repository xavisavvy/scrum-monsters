import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScopedEventBus } from '../events';
import type { AvatarClass, TeamType } from '../../shared/gameEvents';
import { CombatManager } from './CombatManager';

const LOBBY = 'lobby1';

describe('CombatManager: entering a fight that is already running', () => {
  let bus: ScopedEventBus;
  let combat: CombatManager;
  let joined: Array<{ playerId: string; hp: number; maxHp: number }>;
  const classes: Record<string, AvatarClass> = { healer: 'cleric' };

  beforeEach(() => {
    vi.useFakeTimers();
    bus = new ScopedEventBus();
    combat = new CombatManager({ eventBus: bus, getPlayerClass: (_l, id) => classes[id] ?? 'ranger' });
    joined = [];
    bus.on('combat:player_joined_fight', ({ playerId, hp, maxHp }) => { joined.push({ playerId, hp, maxHp }); });
  });

  afterEach(() => {
    combat.cleanupLobby(LOBBY);
    vi.useRealTimers();
  });

  const start = (spectators: string[] = []) =>
    combat.initializeCombat(LOBBY, [
      { id: 'dev1', team: 'developers' },
      ...spectators.map((id) => ({ id, team: 'spectators' as const })),
    ]);
  const join = (playerId: string, team: TeamType = 'developers') =>
    bus.emit('session:player_joined', { lobbyId: LOBBY, playerId, playerName: playerId, team });
  const move = (playerId: string, oldTeam: TeamType, newTeam: TeamType) =>
    bus.emit('session:team_changed', { lobbyId: LOBBY, playerId, oldTeam, newTeam });
  const vote = (playerId: string) =>
    bus.emit('estimation:vote_cast', { lobbyId: LOBBY, playerId, team: 'developers', vote: 3 });
  const state = () => combat.getCombatState(LOBBY)!;

  it('adds a late joiner at full HP and leaves the boss as it was', () => {
    start();
    combat.applyBasicDamageToBoss(LOBBY, 'dev1');
    const { hp, maxHp } = state().boss!;

    join('late');

    expect(state().players.get('late')).toMatchObject({ hp: 100, maxHp: 100, combatState: 'fighting', isDowned: false });
    expect(joined).toEqual([{ playerId: 'late', hp: 100, maxHp: 100 }]);
    expect(state().boss).toMatchObject({ hp, maxHp });
  });

  it('lets a late joiner attack, take damage, be healed, and be downed and revived', () => {
    start();
    join('late');
    join('healer', 'qa');
    const bossHp = state().boss!.hp;

    combat.applyBasicDamageToBoss(LOBBY, 'late');
    expect(state().boss!.hp).toBeLessThan(bossHp);

    combat.applyDamageToPlayer(LOBBY, 'late', 50);
    combat.playerHealTeammate(LOBBY, 'healer', 'late');
    expect(state().players.get('late')!.hp).toBeGreaterThan(50);

    combat.applyDamageToPlayer(LOBBY, 'late', 100);
    expect(state().players.get('late')!.combatState).toBe('downed');
    expect(combat.startRevival(LOBBY, 'healer', 'late')).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(state().players.get('late')!.combatState).toBe('fighting');
  });

  it("a late joiner's vote can be the one that starts the boss's attacks", () => {
    start();
    join('late');
    vote('late');
    expect(state().battleStartTime).toBeDefined();
  });

  it('the boss attacks again when someone joins after every fighter left', () => {
    start();
    vote('dev1');
    bus.emit('session:player_left', { lobbyId: LOBBY, playerId: 'dev1' });
    vi.advanceTimersByTime(60_000);
    const lastAttack = state().boss!.lastAttackAt;

    join('late');
    vi.advanceTimersByTime(60_000);
    expect(state().boss!.lastAttackAt).toBeGreaterThan(lastAttack);
  });

  it('a spectator joining late does not become a fighter', () => {
    start();
    join('watcher', 'spectators');
    expect(state().players.has('watcher')).toBe(false);
    expect(joined).toEqual([]);
  });

  it('a spectator who moves to a team becomes a fighter and loses their minion', () => {
    start(['watcher']);
    move('watcher', 'spectators', 'qa');
    expect(state().minions.has('watcher')).toBe(false);
    expect(state().players.get('watcher')).toMatchObject({ hp: 100, combatState: 'fighting' });
  });

  it('going to Spectators and back neither heals nor revives', () => {
    start();
    combat.applyDamageToPlayer(LOBBY, 'dev1', 100);
    move('dev1', 'developers', 'spectators');
    move('dev1', 'spectators', 'developers');
    expect(state().players.get('dev1')).toMatchObject({ hp: 0, combatState: 'downed' });
    expect(joined).toEqual([]);
  });

  it('a move between the two voting teams changes nothing', () => {
    start();
    combat.applyDamageToPlayer(LOBBY, 'dev1', 30);
    move('dev1', 'developers', 'qa');
    expect(state().players.get('dev1')!.hp).toBe(70);
    expect(joined).toEqual([]);
  });

  it('someone joining once voting is over waits for the next ticket', () => {
    start();
    combat.stopAttackLoops(LOBBY);
    join('late');
    expect(state().players.has('late')).toBe(false);
  });

  it('someone joining after the boss died, while votes are still open, can still act', () => {
    start(['watcher']);
    while (state().boss!.hp > 0) combat.applyBasicDamageToBoss(LOBBY, 'dev1');
    join('late');
    expect(state().players.get('late')!.combatState).toBe('fighting');
  });

  it('does nothing when the lobby has no fight', () => {
    join('late');
    move('late', 'spectators', 'developers');
    expect(combat.getCombatState(LOBBY)).toBeUndefined();
    expect(joined).toEqual([]);
  });
});
