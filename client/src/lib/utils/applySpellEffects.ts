/**
 * applySpellEffects — MAINT-12 pure helpers for spell dispatch.
 *
 * No hooks. Pure functions: resolveTargets + buildAction + applySpellEffects.
 * isLocalCast boolean threads the ONE real divergence between handleLobbyEmote
 * (remote, isLocalCast=false) and handleEmoteSubmit (local, isLocalCast=true):
 * on earthbind/dispel when the caster is a flyer, only the local path calls
 * setFlyHeight(0).
 */

import type { MagicEffectType } from '@/lib/utils/magicWords';
import { getSpellWords, extractSpellTargets, detectMagicWords } from '@/lib/utils/magicWords';
import { VISUAL_ONLY_EFFECTS, TIMED_EFFECT_DURATIONS_MS, type LobbySpellSnapshotEntry } from '@shared/lobbySpells';
import type { BuffAction } from '@/lib/reducers/buffReducer';
import type { Player } from '@/lib/gameTypes';

// ─── resolveTargets ──────────────────────────────────────────────────────────

/**
 * Resolve target player IDs for a spell effect.
 * Mirrors the inline resolveTargets at Lobby.tsx L853–873 (remote) and
 * L1346–1366 (local) — both are identical in logic.
 *
 * Returns matched IDs when message names players, otherwise [casterPlayerId].
 */
export function resolveTargets(
  effectType: MagicEffectType,
  message: string,
  casterPlayerId: string,
  lobbyPlayers: Player[],
): string[] {
  const spellWords = getSpellWords(effectType);
  const targetNames = extractSpellTargets(message, spellWords);

  if (!targetNames) {
    return [casterPlayerId]; // No targets in message — self-cast
  }

  const targetIds: string[] = [];
  for (const name of targetNames) {
    const player = lobbyPlayers.find(
      p => p.name.toLowerCase() === name.toLowerCase(),
    );
    if (player) {
      targetIds.push(player.id);
    }
  }

  return targetIds.length > 0 ? targetIds : [casterPlayerId];
}

// ─── buildAction ─────────────────────────────────────────────────────────────

/**
 * Map a detected MagicEffectType + resolved targets to the correct BuffAction.
 *
 * For non-targeted effects (massacre, earthbind, massrevive, dragon, chaos),
 * targets / lobbyPlayers are used to derive victim lists.
 *
 * invisiblePlayersRef is passed so BREAK_INVISIBILITY can be emitted when an
 * invisible player casts any non-invisibility spell.
 */
export function buildAction(
  effect: MagicEffectType,
  targets: string[],
  casterPlayerId: string,
  isLocalCast: boolean,
  invisiblePlayers: Set<string>,
  lobbyPlayers: Player[],
): BuffAction {
  // Special case: if the caster is invisible and casting a non-invisibility spell,
  // return BREAK_INVISIBILITY (will be dispatched before other effects if needed).
  // NOTE: The caller (applySpellEffects) handles this separately as a trailing dispatch.
  // This function maps each effect to its primary action.

  switch (effect) {
    case 'die':
      return { type: 'DIE', targets };
    case 'revive':
      return { type: 'REVIVE', targets };
    case 'haste':
      return { type: 'HASTE', targets };
    case 'slow':
      return { type: 'SLOW', targets };
    case 'enlarge':
      return { type: 'ENLARGE', targets };
    case 'reduce':
      return { type: 'REDUCE', targets };
    case 'fly':
      return { type: 'FLY', targets };
    case 'hold':
      return { type: 'HOLD', targets };
    case 'petrify':
      return { type: 'PETRIFY', targets };
    case 'invisibility':
      return { type: 'INVISIBILITY', targets };
    case 'earthbind':
      return { type: 'EARTHBIND', targets: [] };
    case 'massacre': {
      const victims = lobbyPlayers
        .filter(p => p.id !== casterPlayerId)
        .map(p => p.id);
      return { type: 'MASSACRE', caster: casterPlayerId, victims };
    }
    case 'massrevive':
      return { type: 'MASSREVIVE' };
    case 'dragon': {
      // Dragon victim selection is done outside the reducer (random + setTimeout)
      // so we return a noop-like placeholder that the caller will skip for dragon.
      // Actual dragon dispatch is handled separately in applySpellEffects.
      return { type: 'MASSREVIVE' }; // placeholder — caller handles dragon specially
    }
    case 'chaos':
      return { type: 'CHAOS' };
    case 'dispel':
      return { type: 'DISPEL', targets };
    default:
      // Noop for visual-only effects (fire, ice, heal, sparkle, etc.) — no buff state change.
      // BREAK_INVISIBILITY for invisible casters is handled as a trailing dispatch in applySpellEffects.
      return { type: 'MASSREVIVE' };
  }
}

// ─── applySpellEffects ───────────────────────────────────────────────────────

/**
 * Run the forEach dispatch loop for all detected spell effects.
 *
 * isLocalCast=true  → local player cast; setFlyHeight(0) called on earthbind/dispel-self
 * isLocalCast=false → remote (socket) cast; setFlyHeight(0) is NOT called
 *
 * Side effects that cannot be in the reducer (timeouts, random victim selection)
 * are handled here alongside dispatch calls.
 *
 * dragon is NOT handled here — it requires random victim selection + external
 * setTimeout that depends on playerPositions state. The caller (handleLobbyEmote /
 * handleEmoteSubmit) keeps its own dragon block unchanged.
 *
 * setMagicEffects / setEmotes signatures are kept for future use; the actual
 * setMagicEffects call and setEmotes auto-remove remain in the caller because
 * the X-position source differs between local (myPosition.x) and remote
 * (playerPositionsRef.current[playerId]?.x).
 */
export function applySpellEffects(
  detectedEffects: MagicEffectType[],
  message: string,
  casterPlayerId: string,
  lobbyPlayers: Player[],
  flyingPlayersRef: Set<string>,         // current flyingPlayers at call-time
  invisiblePlayersRef: Set<string>,      // current invisiblePlayers at call-time
  isLocalCast: boolean,
  dispatch: (action: BuffAction) => void,
  setFlyHeight: (v: number) => void,
  // Kept in signature for API compatibility; callers manage these directly
  _setMagicEffects: unknown,
  _setEmotes: unknown,
  // elapsedMs: time since the cast (snapshot replay). Timed effects already over are skipped.
  options?: { elapsedMs?: number },
): void {
  const elapsedMs = options?.elapsedMs ?? 0;
  const remainingFor = (effect: MagicEffectType): number | null => {
    const duration = TIMED_EFFECT_DURATIONS_MS[effect];
    return duration === undefined ? null : duration - elapsedMs;
  };

  detectedEffects.forEach(effect => {
    // Dragon: fully handled by caller (random victim + external setTimeout)
    if (effect === 'dragon') return;

    // Visual-only: no buff dispatch
    if (VISUAL_ONLY_EFFECTS.includes(effect)) return;

    // Timed effect that already ended: nothing to rebuild
    const remaining = remainingFor(effect);
    if (remaining !== null && remaining <= 0) return;

    const targets = resolveTargets(effect, message, casterPlayerId, lobbyPlayers);
    const action = buildAction(effect, targets, casterPlayerId, isLocalCast, invisiblePlayersRef, lobbyPlayers);
    dispatch(action);

    // HOLD: schedule UNHOLD after 5s (auto-unfreeze) — mirrors original cascade logic
    if (effect === 'hold') {
      targets.forEach(targetId => {
        setTimeout(() => {
          dispatch({ type: 'UNHOLD', targets: [targetId] });
        }, remaining ?? 0);
      });
    }

    // MASSACRE: schedule TAVERN_DARK_END after 15s
    if (effect === 'massacre') {
      setTimeout(() => {
        dispatch({ type: 'TAVERN_DARK_END' });
      }, remaining ?? 0);
    }

    // CHAOS: schedule CHAOS_END after 5s
    if (effect === 'chaos') {
      setTimeout(() => {
        dispatch({ type: 'CHAOS_END' });
      }, remaining ?? 0);
    }

    // isLocalCast divergence: local earthbind/dispel resets self fly height.
    // Remote path (isLocalCast=false) does NOT call setFlyHeight.
    if (isLocalCast && (effect === 'earthbind' || effect === 'dispel')) {
      if (effect === 'earthbind' && flyingPlayersRef.has(casterPlayerId)) {
        setFlyHeight(0);
      }
      if (effect === 'dispel' && targets.includes(casterPlayerId) && flyingPlayersRef.has(casterPlayerId)) {
        setFlyHeight(0);
      }
    }
  });

  // Break invisibility: if caster is invisible and cast a non-invisibility spell,
  // dispatch BREAK_INVISIBILITY as a trailing action (same as original cascade logic).
  if (!detectedEffects.includes('invisibility') && invisiblePlayersRef.has(casterPlayerId)) {
    dispatch({ type: 'BREAK_INVISIBILITY', playerId: casterPlayerId });
  }
}

// ─── replaySpellLog ──────────────────────────────────────────────────────────

/**
 * Rebuild lobby buffs for a rejoining player from the server's spell log.
 * Resets buff state, then replays each entry in order as a remote cast.
 * Pure dispatch: no bubbles, sounds or particles, and dragon is never cast.
 */
export function replaySpellLog(
  entries: LobbySpellSnapshotEntry[],
  lobbyPlayers: Player[],
  dispatch: (action: BuffAction) => void,
  sets: { flying: Set<string>; invisible: Set<string> },
): void {
  dispatch({ type: 'PHASE_RESET' });
  for (const entry of entries) {
    applySpellEffects(
      detectMagicWords(entry.message),
      entry.message,
      entry.playerId,
      lobbyPlayers,
      sets.flying,
      sets.invisible,
      false,
      dispatch,
      () => {},
      null,
      null,
      { elapsedMs: entry.ageMs },
    );
  }
}
