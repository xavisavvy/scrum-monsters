/**
 * Simulated-player behavior model (D-18). Fixed before any balance run; it is NOT a
 * tuning knob (RESEARCH primary risk). Runs on the caller's (fake) global timers.
 */
import type { AvatarClass } from '../../shared/gameEvents';
import { CLASS_ABILITY_CONFIGS } from '../../shared/abilityTypes';
import type { CombatManager } from '../domains/CombatManager';
import type { AbilityManager } from '../domains/AbilityManager';

export const SIM_BEHAVIOR = {
  basicAttackIntervalMs: 1000,
  abilityCheckIntervalMs: 250,
  firstActionDelayMs: 1500,
  masteryTier: 'Master' as const,
  /**
   * D-18 amendment: share of telegraphed boss hits each targeted player is assumed to avoid by
   * reacting to the telegraph. Untelegraphed hits are never avoided. Not a tuning knob.
   */
  telegraphAvoidChance: 0.5,
  source:
    'PlayerController.tsx enforces no cooldown on basic shots (only the Q special has a 5s one), ' +
    'so one deliberate attack per second is assumed; abilities fire as soon as they are ready.',
};

/**
 * 55.1 D-09 voting-round profile: players vote and talk during a round, so far fewer than
 * one basic attack per second. Used by runFight when `roundMs` is set. Not a tuning knob.
 */
export const VOTING_ROUND_BEHAVIOR = {
  basicAttackIntervalMs: 4000,
  roundMs: 90_000,
  source:
    'Live game 2026-12-14: players vote and talk during the round, so far fewer than one basic attack per second; ' +
    '4 s per attack (15 per minute) is assumed, abilities still fire when ready. Round = half the default 3-minute voting timer.',
};

export interface SimPlayersContext {
  lobbyId: string;
  players: Array<{ id: string; avatarClass: AvatarClass }>;
  combatManager: CombatManager;
  abilityManager: AbilityManager;
  onAbilityCast?: () => void;
  /** Override of SIM_BEHAVIOR.basicAttackIntervalMs (voting-round profile). */
  basicAttackIntervalMs?: number;
}

export function startSimPlayers(ctx: SimPlayersContext): { stop(): void } {
  const handles: Array<{ kind: 'timeout' | 'interval'; id: ReturnType<typeof setTimeout> }> = [];

  const isFighting = (playerId: string): boolean => {
    const state = ctx.combatManager.getCombatState(ctx.lobbyId);
    return state?.players.get(playerId)?.combatState === 'fighting';
  };

  ctx.players.forEach((player, index) => {
    const abilityIds = [
      CLASS_ABILITY_CONFIGS[player.avatarClass].ability_1.id,
      CLASS_ABILITY_CONFIGS[player.avatarClass].ability_2.id,
    ];
    const stagger = SIM_BEHAVIOR.firstActionDelayMs + index * 37;

    const start = setTimeout(() => {
      const attack = setInterval(() => {
        const state = ctx.combatManager.getCombatState(ctx.lobbyId);
        if (!state?.boss || state.boss.hp <= 0 || !isFighting(player.id)) return;
        try {
          ctx.combatManager.applyBasicDamageToBoss(ctx.lobbyId, player.id);
        } catch {
          // CombatNotActiveError / PlayerNotInCombatError: the fight moved on
        }
      }, ctx.basicAttackIntervalMs ?? SIM_BEHAVIOR.basicAttackIntervalMs);
      handles.push({ kind: 'interval', id: attack });

      const abilities = setInterval(() => {
        if (!isFighting(player.id)) return;
        for (const abilityId of abilityIds) {
          if (ctx.abilityManager.isOnCooldown(ctx.lobbyId, player.id, abilityId)) continue;
          const result = ctx.abilityManager.useAbility(ctx.lobbyId, player.id, abilityId);
          if (result.success) ctx.onAbilityCast?.();
        }
      }, SIM_BEHAVIOR.abilityCheckIntervalMs);
      handles.push({ kind: 'interval', id: abilities });
    }, stagger);
    handles.push({ kind: 'timeout', id: start });
  });

  return {
    stop() {
      for (const h of handles) {
        if (h.kind === 'interval') clearInterval(h.id);
        else clearTimeout(h.id);
      }
      handles.length = 0;
    },
  };
}
