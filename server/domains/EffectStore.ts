/**
 * EffectStore - active buffs, layered shields and boss debuffs.
 *
 * Extracted from server/domains/index.ts (Phase 54) so CombatManager, AbilityManager and the
 * fight simulator can read effects. Decisions:
 * - D-07: a non-shield buff or boss debuff cast twice refreshes (timer reset, value replaced).
 * - D-08: shields are layers; a hit drains the layer that expires first, then the next.
 * - D-09: one layer per source, no global cap; recasting a source refreshes that layer only.
 * - D-10: layers stay internal; events and reads expose one summed shield total.
 * - D-14: effect_applied / effect_expired events plus snapshot(lobbyId) with relative remainingMs.
 *
 * Internals: three maps (player buffs, shield layers, boss debuffs), each entry holding its own
 * expiry timer. Every read also checks expiresAt > now() on top of the timer (double guard).
 * The clock (`now`) is injectable; timers use global setTimeout/clearTimeout so tests and the
 * simulator can fake them. Randomness never lives here: crit and dodge rolls happen in consumers.
 * With no eventBus the store is silent.
 */

import type { ScopedEventBus } from '../events';
import type { ActiveEffectType, BuffType, DebuffType } from '../../shared/abilityTypes';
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

interface Entry {
  value: number;
  durationMs: number;
  expiresAt: number;
  timer: ReturnType<typeof setTimeout>;
}

export class EffectStore {
  private readonly deps: EffectStoreDeps;
  private readonly buffs = new Map<string, Map<BuffType, Entry>>(); // `${lobbyId}:${playerId}`
  private readonly shields = new Map<string, Map<string, Entry>>(); // `${lobbyId}:${playerId}` -> source
  private readonly debuffs = new Map<string, Map<DebuffType, Entry>>(); // lobbyId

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

  addBuff(lobbyId: string, playerId: string, buffType: BuffType, value: number, durationMs: number): void {
    const k = this.key(lobbyId, playerId);
    let map = this.buffs.get(k);
    if (!map) {
      map = new Map();
      this.buffs.set(k, map);
    }
    const old = map.get(buffType);
    if (old) clearTimeout(old.timer);
    const entry: Entry = {
      value,
      durationMs,
      expiresAt: this.now() + durationMs,
      timer: setTimeout(() => {
        const m = this.buffs.get(k);
        if (m?.get(buffType) === entry) {
          m.delete(buffType);
          if (m.size === 0) this.buffs.delete(k);
          this.emitExpired(lobbyId, 'player', playerId, buffType);
        }
      }, durationMs),
    };
    map.set(buffType, entry);
    this.emitApplied(lobbyId, 'player', playerId, buffType, value, entry);
  }

  private readBuff(lobbyId: string, playerId: string, buffType: BuffType): number | undefined {
    const entry = this.buffs.get(this.key(lobbyId, playerId))?.get(buffType);
    return this.live(entry) ? entry.value : undefined;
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
    let map = this.debuffs.get(lobbyId);
    if (!map) {
      map = new Map();
      this.debuffs.set(lobbyId, map);
    }
    const old = map.get(debuffType);
    if (old) clearTimeout(old.timer);
    const entry: Entry = {
      value,
      durationMs,
      expiresAt: this.now() + durationMs,
      timer: setTimeout(() => {
        const m = this.debuffs.get(lobbyId);
        if (m?.get(debuffType) === entry) {
          m.delete(debuffType);
          if (m.size === 0) this.debuffs.delete(lobbyId);
          this.emitExpired(lobbyId, 'boss', undefined, debuffType);
        }
      }, durationMs),
    };
    map.set(debuffType, entry);
    this.emitApplied(lobbyId, 'boss', undefined, debuffType, value, entry);
  }

  getAttackSlowPercent(lobbyId: string): number {
    const entry = this.debuffs.get(lobbyId)?.get('attack_slow');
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

    for (const [k, map] of this.buffs) {
      if (!k.startsWith(prefix)) continue;
      const playerId = k.slice(prefix.length);
      for (const [type, e] of map) if (this.live(e)) out.push(toSnap('player', playerId, type, e));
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

  /** Clear every timer for the lobby. Emits nothing. */
  cleanupLobby(lobbyId: string): void {
    const prefix = `${lobbyId}:`;
    for (const store of [this.buffs, this.shields]) {
      for (const [k, map] of store) {
        if (!k.startsWith(prefix)) continue;
        for (const e of map.values()) clearTimeout(e.timer);
        store.delete(k);
      }
    }
    const bossMap = this.debuffs.get(lobbyId);
    if (bossMap) {
      for (const e of bossMap.values()) clearTimeout(e.timer);
      this.debuffs.delete(lobbyId);
    }
  }
}
