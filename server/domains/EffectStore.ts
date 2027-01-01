/**
 * EffectStore - active buffs, layered shields, player debuffs and boss debuffs.
 *
 * Extracted from server/domains/index.ts (Phase 54) so CombatManager, AbilityManager and the
 * fight simulator can read effects. Decisions:
 * - D-07: a non-shield buff or boss debuff cast twice refreshes (timer reset, value replaced).
 *   Buffs keep one entry per source (ability id, item) like shields, and reads/events use the
 *   strongest live one, so a weaker party buff never overwrites a stronger one (review WR-04).
 * - D-08: shields are layers; a hit drains the layer that expires first, then the next.
 * - D-09: one layer per source, no global cap; recasting a source refreshes that layer only.
 * - D-10: layers stay internal; events and reads expose one summed shield total.
 * - D-14: effect_applied / effect_expired events plus snapshot(lobbyId) with relative remainingMs.
 *
 * Player debuffs (Phase 59: silenced, drained) live in the buff map, so they expire, snapshot
 * and clean up the same way.
 *
 * Internals: three maps (player buffs and debuffs, shield layers, boss debuffs), each entry
 * holding its own expiry timer. Every read also checks expiresAt > now() on top of the timer (double guard).
 * The clock (`now`) is injectable; timers use global setTimeout/clearTimeout so tests and the
 * simulator can fake them. Randomness never lives here: crit and dodge rolls happen in consumers.
 * With no eventBus the store is silent.
 */

import type { ScopedEventBus } from '../events';
import type {
  ActiveEffectType,
  BossEffectType,
  BuffType,
  DebuffType,
  PlayerDebuffType,
} from '../../shared/abilityTypes';
import type { ActiveEffectSnapshot } from '../../shared/gameEvents';

export interface EffectStoreDeps {
  eventBus?: ScopedEventBus;
  now?: () => number;
}

export interface ShieldAbsorbResult {
  absorbed: number;
  remaining: number;
  shieldRemaining: number;
}

/** What the per-player map holds: ability and item buffs, and boss debuffs on a player. */
type PlayerEffectType = BuffType | PlayerDebuffType;
const PLAYER_DEBUFFS: readonly PlayerDebuffType[] = ['silenced', 'drained'];

interface Entry {
  value: number;
  durationMs: number;
  expiresAt: number;
  timer: ReturnType<typeof setTimeout>;
}

export class EffectStore {
  private readonly deps: EffectStoreDeps;
  private readonly buffs = new Map<string, Map<PlayerEffectType, Map<string, Entry>>>(); // `${lobbyId}:${playerId}` -> type -> source
  private readonly shields = new Map<string, Map<string, Entry>>(); // `${lobbyId}:${playerId}` -> source
  private readonly debuffs = new Map<string, Map<BossEffectType, Entry>>(); // lobbyId

  constructor(deps: EffectStoreDeps = {}) {
    this.deps = deps;
  }

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  private key(lobbyId: string, playerId: string): string {
    return `${lobbyId}:${playerId}`;
  }

  private live(entry: Entry | undefined): entry is Entry {
    return !!entry && entry.expiresAt > this.now();
  }

  private emitApplied(
    lobbyId: string,
    targetKind: 'player' | 'boss',
    playerId: string | undefined,
    effectType: ActiveEffectType,
    value: number,
    entry: Entry,
  ): void {
    this.deps.eventBus?.emit('combat:effect_applied', {
      lobbyId,
      targetKind,
      ...(playerId !== undefined ? { playerId } : {}),
      effectType,
      value,
      remainingMs: Math.max(0, entry.expiresAt - this.now()),
      durationMs: entry.durationMs,
    });
  }

  private emitExpired(
    lobbyId: string,
    targetKind: 'player' | 'boss',
    playerId: string | undefined,
    effectType: ActiveEffectType,
  ): void {
    this.deps.eventBus?.emit('combat:effect_expired', {
      lobbyId,
      targetKind,
      ...(playerId !== undefined ? { playerId } : {}),
      effectType,
    });
  }

  // ---------------------------------------------------------------------------
  // Player buffs (D-07 refresh)
  // ---------------------------------------------------------------------------

  /**
   * Add or refresh a buff. `source` (ability id or item) keys the entry: recasting the same
   * source refreshes it (D-07); a different source gets its own entry and the strongest live
   * entry wins on read. Defaults to the buff type, i.e. one source.
   */
  addBuff(
    lobbyId: string,
    playerId: string,
    buffType: BuffType,
    value: number,
    durationMs: number,
    source: string = buffType,
  ): void {
    this.setPlayerEffect(lobbyId, playerId, buffType, value, durationMs, source);
  }

  private setPlayerEffect(
    lobbyId: string,
    playerId: string,
    buffType: PlayerEffectType,
    value: number,
    durationMs: number,
    source: string,
  ): void {
    const k = this.key(lobbyId, playerId);
    let byType = this.buffs.get(k);
    if (!byType) {
      byType = new Map();
      this.buffs.set(k, byType);
    }
    let bySource = byType.get(buffType);
    if (!bySource) {
      bySource = new Map();
      byType.set(buffType, bySource);
    }
    const old = bySource.get(source);
    if (old) clearTimeout(old.timer);
    const entry: Entry = {
      value,
      durationMs,
      expiresAt: this.now() + durationMs,
      timer: setTimeout(() => {
        const sources = this.buffs.get(k)?.get(buffType);
        if (sources?.get(source) === entry) {
          sources.delete(source);
          this.pruneBuffMaps(k, buffType);
          this.emitBuffSummary(lobbyId, playerId, buffType);
        }
      }, durationMs),
    };
    bySource.set(source, entry);
    this.emitBuffSummary(lobbyId, playerId, buffType);
  }

  private pruneBuffMaps(k: string, buffType: PlayerEffectType): void {
    const byType = this.buffs.get(k);
    if (!byType) return;
    if (byType.get(buffType)?.size === 0) byType.delete(buffType);
    if (byType.size === 0) this.buffs.delete(k);
  }

  /** Strongest live entry of one buff type (ties: the one lasting longer). */
  private buffSummary(lobbyId: string, playerId: string, buffType: PlayerEffectType): Entry | undefined {
    const sources = this.buffs.get(this.key(lobbyId, playerId))?.get(buffType);
    if (!sources) return undefined;
    let best: Entry | undefined;
    for (const e of sources.values()) {
      if (!this.live(e)) continue;
      if (!best || e.value > best.value || (e.value === best.value && e.expiresAt > best.expiresAt)) best = e;
    }
    return best;
  }

  private emitBuffSummary(lobbyId: string, playerId: string, buffType: PlayerEffectType): void {
    const summary = this.buffSummary(lobbyId, playerId, buffType);
    if (summary) this.emitApplied(lobbyId, 'player', playerId, buffType, summary.value, summary);
    else this.emitExpired(lobbyId, 'player', playerId, buffType);
  }

  private readBuff(lobbyId: string, playerId: string, buffType: PlayerEffectType): number | undefined {
    return this.buffSummary(lobbyId, playerId, buffType)?.value;
  }

  getDamageMultiplier(lobbyId: string, playerId: string): number {
    return this.readBuff(lobbyId, playerId, 'damage_boost') ?? 1.0;
  }

  getCritChance(lobbyId: string, playerId: string): number {
    return this.readBuff(lobbyId, playerId, 'crit_boost') ?? 0;
  }

  getDodgeChance(lobbyId: string, playerId: string): number {
    return this.readBuff(lobbyId, playerId, 'dodge') ?? 0;
  }

  getCooldownReductionPercent(lobbyId: string, playerId: string): number {
    return this.readBuff(lobbyId, playerId, 'cooldown_reduction') ?? 0;
  }

  // ---------------------------------------------------------------------------
  // Player debuffs (Phase 59 D-08, D-09)
  // ---------------------------------------------------------------------------

  /** Add or refresh a debuff a boss put on a player. A second one restarts the time. */
  addPlayerDebuff(
    lobbyId: string,
    playerId: string,
    type: PlayerDebuffType,
    value: number,
    durationMs: number,
  ): void {
    this.setPlayerEffect(lobbyId, playerId, type, value, durationMs, type);
  }

  isSilenced(lobbyId: string, playerId: string): boolean {
    return this.readBuff(lobbyId, playerId, 'silenced') !== undefined;
  }

  /** Percent taken off the player's own hits; 0 when not drained. */
  getDrainPercent(lobbyId: string, playerId: string): number {
    return this.readBuff(lobbyId, playerId, 'drained') ?? 0;
  }

  /**
   * End every player debuff in the lobby, emitting effect_expired for each live one. Used
   * when a fight ends; buffs and shields are left alone.
   */
  clearPlayerDebuffs(lobbyId: string): void {
    const prefix = `${lobbyId}:`;
    for (const k of this.buffs.keys()) {
      if (!k.startsWith(prefix)) continue;
      this.clearDebuffsFor(lobbyId, k.slice(prefix.length));
    }
  }

  /**
   * End one player's debuffs (Phase 60 D-13: Cleanse), emitting effect_expired for each live
   * one and returning their types. Buffs and shields are left alone.
   */
  clearDebuffsFor(lobbyId: string, playerId: string): PlayerDebuffType[] {
    const k = this.key(lobbyId, playerId);
    const ended: PlayerDebuffType[] = [];
    for (const type of PLAYER_DEBUFFS) {
      const sources = this.buffs.get(k)?.get(type);
      if (!sources) continue;
      const wasLive = this.buffSummary(lobbyId, playerId, type) !== undefined;
      for (const e of sources.values()) clearTimeout(e.timer);
      sources.clear();
      this.pruneBuffMaps(k, type);
      if (wasLive) {
        ended.push(type);
        this.emitExpired(lobbyId, 'player', playerId, type);
      }
    }
    return ended;
  }

  // ---------------------------------------------------------------------------
  // Shield layers (D-08, D-09, D-10)
  // ---------------------------------------------------------------------------

  addShield(lobbyId: string, playerId: string, source: string, value: number, durationMs: number): void {
    const k = this.key(lobbyId, playerId);
    let map = this.shields.get(k);
    if (!map) {
      map = new Map();
      this.shields.set(k, map);
    }
    const old = map.get(source);
    if (old) clearTimeout(old.timer);
    const entry: Entry = {
      value,
      durationMs,
      expiresAt: this.now() + durationMs,
      timer: setTimeout(() => {
        const m = this.shields.get(k);
        if (m?.get(source) === entry) {
          m.delete(source);
          if (m.size === 0) this.shields.delete(k);
          this.emitShieldSummary(lobbyId, playerId);
        }
      }, durationMs),
    };
    map.set(source, entry);
    this.emitShieldSummary(lobbyId, playerId);
  }

  private liveLayers(lobbyId: string, playerId: string): Array<[string, Entry]> {
    const map = this.shields.get(this.key(lobbyId, playerId));
    if (!map) return [];
    return [...map.entries()].filter(([, e]) => this.live(e));
  }

  /** Summed shield as a snapshot entry (value of all layers; timing of the layer expiring last). */
  private shieldSummary(lobbyId: string, playerId: string): Entry | undefined {
    const layers = this.liveLayers(lobbyId, playerId);
    if (layers.length === 0) return undefined;
    let last = layers[0][1];
    let total = 0;
    for (const [, e] of layers) {
      total += e.value;
      if (e.expiresAt > last.expiresAt) last = e;
    }
    return { ...last, value: total };
  }

  private emitShieldSummary(lobbyId: string, playerId: string): void {
    const summary = this.shieldSummary(lobbyId, playerId);
    if (summary) this.emitApplied(lobbyId, 'player', playerId, 'shield', summary.value, summary);
    else this.emitExpired(lobbyId, 'player', playerId, 'shield');
  }

  getShieldTotal(lobbyId: string, playerId: string): number {
    let total = 0;
    for (const [, e] of this.liveLayers(lobbyId, playerId)) total += e.value;
    return total;
  }

  /** Drain layers earliest-expiry first. */
  absorbShield(lobbyId: string, playerId: string, damage: number): ShieldAbsorbResult {
    const layers = this.liveLayers(lobbyId, playerId).sort((a, b) => a[1].expiresAt - b[1].expiresAt);
    if (layers.length === 0 || damage <= 0) {
      return { absorbed: 0, remaining: damage, shieldRemaining: this.getShieldTotal(lobbyId, playerId) };
    }
    const k = this.key(lobbyId, playerId);
    const map = this.shields.get(k)!;
    let left = damage;
    let layerChanged = false;
    for (const [source, entry] of layers) {
      if (left <= 0) break;
      const take = Math.min(entry.value, left);
      entry.value -= take;
      left -= take;
      layerChanged = true;
      if (entry.value <= 0) {
        clearTimeout(entry.timer);
        map.delete(source);
      }
    }
    if (map.size === 0) this.shields.delete(k);
    if (layerChanged) this.emitShieldSummary(lobbyId, playerId);
    return {
      absorbed: damage - left,
      remaining: left,
      shieldRemaining: this.getShieldTotal(lobbyId, playerId),
    };
  }

  // ---------------------------------------------------------------------------
  // Boss debuffs (D-07 refresh, boss-scoped)
  // ---------------------------------------------------------------------------

  addDebuff(lobbyId: string, _casterId: string, debuffType: DebuffType, value: number, durationMs: number): void {
    this.setBossEffect(lobbyId, debuffType, value, durationMs, durationMs);
  }

  /** The boss is phased out for `remainingMs` more of a `durationMs` window (Phase 59 D-03). */
  setPhasedOut(lobbyId: string, remainingMs: number, durationMs: number): void {
    this.setBossEffect(lobbyId, 'phased_out', 1, remainingMs, durationMs);
  }

  /** End the phase-out now, emitting effect_expired only if it was still live. */
  clearPhasedOut(lobbyId: string): void {
    const map = this.debuffs.get(lobbyId);
    const entry = map?.get('phased_out');
    if (!map || !entry) return;
    clearTimeout(entry.timer);
    map.delete('phased_out');
    if (map.size === 0) this.debuffs.delete(lobbyId);
    if (this.live(entry)) this.emitExpired(lobbyId, 'boss', undefined, 'phased_out');
  }

  private setBossEffect(
    lobbyId: string,
    effectType: BossEffectType,
    value: number,
    remainingMs: number,
    durationMs: number,
  ): void {
    let map = this.debuffs.get(lobbyId);
    if (!map) {
      map = new Map();
      this.debuffs.set(lobbyId, map);
    }
    const old = map.get(effectType);
    if (old) clearTimeout(old.timer);
    const entry: Entry = {
      value,
      durationMs,
      expiresAt: this.now() + remainingMs,
      timer: setTimeout(() => {
        const m = this.debuffs.get(lobbyId);
        if (m?.get(effectType) === entry) {
          m.delete(effectType);
          if (m.size === 0) this.debuffs.delete(lobbyId);
          this.emitExpired(lobbyId, 'boss', undefined, effectType);
        }
      }, remainingMs),
    };
    map.set(effectType, entry);
    this.emitApplied(lobbyId, 'boss', undefined, effectType, value, entry);
  }

  getAttackSlowPercent(lobbyId: string): number {
    const entry = this.debuffs.get(lobbyId)?.get('attack_slow');
    return this.live(entry) ? entry.value : 0;
  }

  /** Percent added to players' hits while the boss is exposed (Phase 60 D-01); 0 otherwise. */
  getExposedPercent(lobbyId: string): number {
    const entry = this.debuffs.get(lobbyId)?.get('exposed');
    return this.live(entry) ? entry.value : 0;
  }

  // ---------------------------------------------------------------------------
  // Snapshot + cleanup
  // ---------------------------------------------------------------------------

  /** Every active effect in one lobby, with relative remainingMs (D-14). Other lobbies excluded. */
  snapshot(lobbyId: string): ActiveEffectSnapshot[] {
    const prefix = `${lobbyId}:`;
    const out: ActiveEffectSnapshot[] = [];
    const toSnap = (
      targetKind: 'player' | 'boss',
      playerId: string | undefined,
      effectType: ActiveEffectType,
      e: Entry,
    ): ActiveEffectSnapshot => ({
      targetKind,
      ...(playerId !== undefined ? { playerId } : {}),
      effectType,
      value: e.value,
      remainingMs: Math.max(0, e.expiresAt - this.now()),
      durationMs: e.durationMs,
    });

    for (const [k, byType] of this.buffs) {
      if (!k.startsWith(prefix)) continue;
      const playerId = k.slice(prefix.length);
      for (const type of byType.keys()) {
        const summary = this.buffSummary(lobbyId, playerId, type);
        if (summary) out.push(toSnap('player', playerId, type, summary));
      }
    }
    for (const k of this.shields.keys()) {
      if (!k.startsWith(prefix)) continue;
      const playerId = k.slice(prefix.length);
      const summary = this.shieldSummary(lobbyId, playerId);
      if (summary) out.push(toSnap('player', playerId, 'shield', summary));
    }
    const bossMap = this.debuffs.get(lobbyId);
    if (bossMap) for (const [type, e] of bossMap) if (this.live(e)) out.push(toSnap('boss', undefined, type, e));
    return out;
  }

  /**
   * Remove one player's buffs and shield layers, emitting effect_expired for each live one
   * so clients drop the icons. Used when a player leaves the lobby (review WR-03).
   */
  clearPlayerEffects(lobbyId: string, playerId: string): void {
    const k = this.key(lobbyId, playerId);
    const byType = this.buffs.get(k);
    if (byType) {
      for (const [type, sources] of byType) {
        const wasLive = this.buffSummary(lobbyId, playerId, type) !== undefined;
        for (const e of sources.values()) clearTimeout(e.timer);
        sources.clear();
        if (wasLive) this.emitExpired(lobbyId, 'player', playerId, type);
      }
      this.buffs.delete(k);
    }
    const shieldMap = this.shields.get(k);
    if (shieldMap) {
      const wasLive = this.getShieldTotal(lobbyId, playerId) > 0;
      for (const e of shieldMap.values()) clearTimeout(e.timer);
      this.shields.delete(k);
      if (wasLive) this.emitExpired(lobbyId, 'player', playerId, 'shield');
    }
  }

  /**
   * End every effect in the lobby, emitting effect_expired for each live one so clients match.
   * Used when combat starts for a new ticket: effects never cross into the next fight (WR-03).
   */
  clearLobbyEffects(lobbyId: string): void {
    const prefix = `${lobbyId}:`;
    const playerIds = new Set<string>();
    for (const store of [this.buffs, this.shields]) {
      for (const k of store.keys()) if (k.startsWith(prefix)) playerIds.add(k.slice(prefix.length));
    }
    for (const playerId of playerIds) this.clearPlayerEffects(lobbyId, playerId);
    const bossMap = this.debuffs.get(lobbyId);
    if (bossMap) {
      for (const [type, e] of bossMap) {
        clearTimeout(e.timer);
        if (this.live(e)) this.emitExpired(lobbyId, 'boss', undefined, type);
      }
      this.debuffs.delete(lobbyId);
    }
  }

  /** Clear every timer for the lobby. Emits nothing (the lobby is gone). */
  cleanupLobby(lobbyId: string): void {
    const prefix = `${lobbyId}:`;
    for (const [k, byType] of this.buffs) {
      if (!k.startsWith(prefix)) continue;
      for (const sources of byType.values()) for (const e of sources.values()) clearTimeout(e.timer);
      this.buffs.delete(k);
    }
    for (const [k, map] of this.shields) {
      if (!k.startsWith(prefix)) continue;
      for (const e of map.values()) clearTimeout(e.timer);
      this.shields.delete(k);
    }
    const bossMap = this.debuffs.get(lobbyId);
    if (bossMap) {
      for (const e of bossMap.values()) clearTimeout(e.timer);
      this.debuffs.delete(lobbyId);
    }
  }
}
