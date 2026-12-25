/**
 * Headless fight simulator core (BAL-02, D-16/D-17/D-18).
 *
 * Runs one boss fight on the real CombatManager, AbilityManager, EffectStore, BossAI and the
 * shared combat effect hooks (server/domains/combatEffects.ts) under a virtual clock
 * (@sinonjs/fake-timers). Every roll comes from one seeded rng, so a seed reproduces the
 * fight exactly. The simulator never imports server/domains/index.ts (production singletons).
 *
 * Spectators (and their minions) are simulated only when `spectators` is set.
 * Excluded from the simulation (the report prints this list): minions by default, items,
 * combos, consensus team attack and countdown, estimation, progression and levels, revives,
 * and client-reported projectile damage. Players act per SIM_BEHAVIOR (simPlayer.ts).
 */
import FakeTimers from '@sinonjs/fake-timers';
import { ScopedEventBus } from '../events';
import { CombatManager } from '../domains/CombatManager';
import { AbilityManager } from '../domains/AbilityManager';
import { EffectStore } from '../domains/EffectStore';
import { createCombatEffectDeps, wireCombatEffects } from '../domains/combatEffects';
import { getBossBehavior, getBossTypeFromSprite } from '../domains/boss-ai';
import type { BossType } from '../domains/boss-ai/types';
import type { AvatarClass } from '../../shared/gameEvents';
import { MASTERY_TIERS } from '../../shared/classMasteryTypes';
import { deriveSeed, mulberry32 } from './rng';
import { SIM_BEHAVIOR, VOTING_ROUND_BEHAVIOR, startSimPlayers } from './simPlayer';

export interface RunFightOptions {
  bossType: BossType;
  classes: AvatarClass[];
  seed: number;
  effects?: 'live' | 'inert';
  maxDurationMs?: number;
  /** Extra spectator players (team 'spectators') passed to initializeCombat; they start minions. */
  spectators?: number;
  /**
   * Voting-round profile (55.1 D-09): sim players attack at VOTING_ROUND_BEHAVIOR's rate, the boss
   * is sized for this round length and the fight stops at round end (outcome 'round_end').
   */
  roundMs?: number;
  /** Test-only override of SIM_BEHAVIOR.telegraphAvoidChance. */
  telegraphAvoidChance?: number;
}

export interface FightResult {
  bossType: BossType;
  classes: AvatarClass[];
  seed: number;
  effects: 'live' | 'inert';
  outcome: 'win' | 'wipe' | 'timeout' | 'round_end';
  /** Battle start (first vote) to end. */
  durationMs: number;
  bossMaxHp: number;
  bossHpRemaining: number;
  /** bossHpRemaining / bossMaxHp (0 when the boss died). */
  remainingFraction: number;
  spectators: number;
  playersDowned: number;
  damageTaken: number;
  crits: number;
  dodges: number;
  shieldAbsorbed: number;
  abilityCasts: number;
  /** Telegraphed hits a targeted player avoided (D-18 amendment). */
  avoidedHits: number;
  /** Player attacks that missed a phased-out boss. */
  misses: number;
  /** Silences and drains a boss put on players, one per player each time. */
  silences: number;
  drains: number;
  /** FNV-1a hex over the ordered combat event log. */
  eventLogHash: string;
}

const LOBBY = 'sim-lobby';
const DEFAULT_MAX_DURATION_MS = 600_000;
const TICK_MS = 100;
/** Virtual time at the start of a fight. Not 0, so no truthiness check can meet a zero clock. */
export const SIM_EPOCH_MS = 1_000_000;

/** Events folded into the event-log hash, in a fixed order. */
const LOGGED_EVENTS = [
  'combat:boss_damaged',
  'combat:player_damaged',
  'combat:player_dodged',
  'combat:shield_absorbed',
  'combat:player_downed',
  'combat:player_healed',
  'combat:boss_phase_transition',
  'combat:boss_telegraph',
  'ability:used',
  'combat:boss_defeated',
  'combat:attack_missed',
] as const;

function fnvStep(h: number, text: string): number {
  let out = h;
  for (let i = 0; i < text.length; i++) {
    out ^= text.charCodeAt(i);
    out = Math.imul(out, 0x01000193);
  }
  return out >>> 0;
}

export function runFight(opts: RunFightOptions): FightResult {
  const live = (opts.effects ?? 'live') === 'live';
  const maxDurationMs = opts.maxDurationMs ?? DEFAULT_MAX_DURATION_MS;

  // Install the virtual clock BEFORE constructing anything that reads time or schedules timers.
  const clock = FakeTimers.install({
    now: SIM_EPOCH_MS,
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
  });

  const players = opts.classes.map((avatarClass, i) => ({ id: `p${i}`, avatarClass }));
  const classById = new Map<string, AvatarClass>(players.map((p) => [p.id, p.avatarClass]));
  const getPlayerClass = (_lobbyId: string, playerId: string): AvatarClass | null =>
    classById.get(playerId) ?? null;

  let simPlayers: { stop(): void } | undefined;
  let wiring: { dispose(): void } | undefined;
  let combatManager: CombatManager | undefined;
  let abilityManager: AbilityManager | undefined;
  let effectStore: EffectStore | undefined;

  try {
    const rng = mulberry32(opts.seed);
    const eventBus = new ScopedEventBus();
    const store = new EffectStore({ eventBus });
    effectStore = store;

    // D-18 amendment: telegraph avoidance. A separate seeded stream keeps the gameplay rng's
    // roll sequence unchanged. Telegraphs announce when (and, if single-target, on whom) damage
    // lands; a hit arriving at exactly that virtual time is the telegraphed hit.
    const avoidChance = opts.telegraphAvoidChance ?? SIM_BEHAVIOR.telegraphAvoidChance;
    const avoidRng = mulberry32(deriveSeed(opts.seed, 'telegraph-avoid', 0xa701d));
    const landings = new Map<number, Set<string> | 'all'>();
    let avoidedHits = 0;
    eventBus.on('combat:boss_telegraph', (payload: unknown) => {
      const p = payload as { targetId?: string; delayMs?: number; kind?: string };
      // A mechanic's warning announces no hit, so there is nothing to avoid.
      if (p.kind !== undefined || typeof p.delayMs !== 'number') return;
      const at = Date.now() + p.delayMs;
      const existing = landings.get(at);
      if (!p.targetId || existing === 'all') {
        landings.set(at, 'all');
      } else if (existing) {
        existing.add(p.targetId);
      } else {
        landings.set(at, new Set([p.targetId]));
      }
    });
    const isTelegraphedHit = (playerId: string): boolean => {
      const entry = landings.get(Date.now());
      return entry === 'all' || (entry !== undefined && entry.has(playerId));
    };

    const effectDeps = createCombatEffectDeps({
      eventBus,
      effectStore: store,
      rng,
      effects: live ? 'live' : 'inert',
    });
    const baseInterceptor = effectDeps.combat.damageInterceptor;
    const damageInterceptor: typeof baseInterceptor = (lobbyId, playerId, damage, applyFn) => {
      if (damage > 0 && isTelegraphedHit(playerId) && avoidRng() < avoidChance) {
        avoidedHits++;
        return;
      }
      baseInterceptor(lobbyId, playerId, damage, applyFn);
    };

    const combat = new CombatManager({
      eventBus,
      getPlayerTeam: (_l, id) => (id.startsWith('s') ? 'spectators' : 'developers'),
      getPlayerClass,
      classMasteryManager: {
        getMasteryMultiplier: () => MASTERY_TIERS.Master.statMultiplier,
        getUnlockedAbilities: () => ['class_ability_1', 'class_ability_2'],
      },
      ...effectDeps.combat,
      damageInterceptor,
    });
    combatManager = combat;

    const abilities = new AbilityManager({
      eventBus,
      combatManager: {
        getCombatState: (l) => combat.getCombatState(l),
        canUseClassAbility: (l, p, a) => combat.canUseClassAbility(l, p, a),
      },
      getPlayerClass,
      ...effectDeps.abilities,
    });
    abilityManager = abilities;

    wiring = wireCombatEffects({ eventBus, combatManager: combat, effectStore: store });

    // Counters and the running event-log hash.
    let hash = 0x811c9dc5;
    let crits = 0;
    let dodges = 0;
    let shieldAbsorbed = 0;
    let damageTaken = 0;
    let playersDowned = 0;
    let abilityCasts = 0;
    let misses = 0;
    let silences = 0;
    let drains = 0;
    // Only the player debuffs: hashing every effect would change the recorded hashes of
    // fights that have none.
    eventBus.on('combat:effect_applied', (payload) => {
      if (payload.effectType === 'silenced') silences++;
      else if (payload.effectType === 'drained') drains++;
      else return;
      hash = fnvStep(hash, `${Date.now()}|combat:effect_applied|${JSON.stringify(payload)}`);
    });
    for (const name of LOGGED_EVENTS) {
      eventBus.on(name, (payload: unknown) => {
        hash = fnvStep(hash, `${Date.now()}|${name}|${JSON.stringify(payload)}`);
        const p = payload as Record<string, unknown>;
        if (name === 'combat:boss_damaged' && p.isCrit) crits++;
        else if (name === 'combat:player_damaged') damageTaken += Number(p.damage ?? 0);
        else if (name === 'combat:player_dodged') dodges++;
        else if (name === 'combat:shield_absorbed') shieldAbsorbed += Number(p.absorbed ?? 0);
        else if (name === 'combat:player_downed') playersDowned++;
        else if (name === 'ability:used') abilityCasts++;
        else if (name === 'combat:attack_missed') misses++;
      });
    }

    const bossBehavior = getBossBehavior(opts.bossType);
    const spectatorCount = opts.spectators ?? 0;
    const spectatorPlayers = Array.from({ length: spectatorCount }, (_, i) => ({
      id: `s${i}`,
      team: 'spectators' as const,
    }));
    combat.initializeCombat(
      LOBBY,
      [...players.map((p) => ({ id: p.id, team: 'developers' as const })), ...spectatorPlayers],
      0,
      bossBehavior.sprite,
      opts.roundMs !== undefined ? { expectedRoundMs: opts.roundMs } : undefined,
    );
    const initial = combat.getCombatState(LOBBY);
    const bossType = (initial?.boss?.bossType ?? getBossTypeFromSprite(bossBehavior.sprite)) as BossType;
    const bossMaxHp = initial?.boss?.maxHp ?? 0;

    // The first vote per lobby starts the boss attack loop and the battle modifier loop.
    const battleStart = clock.now;
    for (const p of players) {
      eventBus.emit('estimation:vote_cast', {
        lobbyId: LOBBY,
        playerId: p.id,
        vote: 5,
        team: 'developers',
      });
    }

    simPlayers = startSimPlayers({
      lobbyId: LOBBY,
      players,
      combatManager: combat,
      abilityManager: abilities,
      basicAttackIntervalMs:
        opts.roundMs !== undefined ? VOTING_ROUND_BEHAVIOR.basicAttackIntervalMs : undefined,
    });

    let outcome: FightResult['outcome'] = 'timeout';
    for (;;) {
      clock.tick(TICK_MS);
      const state = combat.getCombatState(LOBBY);
      if (!state?.boss) break;
      if (state.boss.hp <= 0) {
        outcome = 'win';
        break;
      }
      // Wipe predicate: same as server/gameState.ts checkGameOver (no players => not over).
      const all = [...state.players.values()];
      if (all.length > 0 && all.every((p) => p.isDowned || p.combatState === 'ghost')) {
        outcome = 'wipe';
        break;
      }
      if (opts.roundMs !== undefined && clock.now - battleStart >= opts.roundMs) {
        outcome = 'round_end';
        break;
      }
      if (clock.now - battleStart >= maxDurationMs) break;
    }

    const finalState = combat.getCombatState(LOBBY);
    const bossHpRemaining = Math.max(0, finalState?.boss?.hp ?? 0);
    return {
      bossType,
      classes: [...opts.classes],
      seed: opts.seed,
      effects: live ? 'live' : 'inert',
      outcome,
      durationMs: Math.min(clock.now - battleStart, maxDurationMs),
      bossMaxHp,
      bossHpRemaining,
      remainingFraction: bossMaxHp > 0 ? bossHpRemaining / bossMaxHp : 0,
      spectators: spectatorCount,
      playersDowned,
      damageTaken,
      crits,
      dodges,
      shieldAbsorbed,
      abilityCasts,
      avoidedHits,
      misses,
      silences,
      drains,
      eventLogHash: hash.toString(16).padStart(8, '0'),
    };
  } finally {
    simPlayers?.stop();
    wiring?.dispose();
    combatManager?.cleanupLobby(LOBBY);
    abilityManager?.cleanupLobby(LOBBY);
    effectStore?.cleanupLobby(LOBBY);
    clock.uninstall();
  }
}
