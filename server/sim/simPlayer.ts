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

export interface SimPlayersContext {
  lobbyId: string;
  players: Array<{ id: string; avatarClass: AvatarClass }>;
  combatManager: CombatManager;
  abilityManager: AbilityManager;
  onAbilityCast?: () => void;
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
      }, SIM_BEHAVIOR.basicAttackIntervalMs);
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
