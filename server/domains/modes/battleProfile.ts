import type { Lobby } from '../../../shared/gameEvents';
import { BOSS_INTRO_MS } from '../../../shared/bossTypes';
import { getBossBehavior, getBossTypeFromSprite } from '../boss-ai';
import { createBossFromTickets, initializeCombatForTicket } from '../../bossFactory';
import { BATTLE_ESTIMATION_RULES } from './estimationRules';
import type { GameModeProfile, ModeProfileDeps } from './index';

/**
 * The session's number for the next ticket to be fought. Counted from completed
 * tickets, so it starts again at 1 when the team plays again.
 */
function upcomingTicketNumber(lobby: Lobby): number {
  return (lobby.completedTickets?.length ?? 0) + 1;
}

/**
 * The sprite to introduce this round: a boss that unlocks after ticket 1 and that
 * this game hasn't met yet (D-15).
 */
function unmetBossSprite(lobby: Lobby): string | undefined {
  const sprite = lobby.boss?.sprite;
  const bossType = sprite ? getBossTypeFromSprite(sprite) : undefined;
  if (!sprite || !bossType || (getBossBehavior(bossType).unlockTicket ?? 1) <= 1) return undefined;
  return lobby.seenBossIntros?.includes(sprite) ? undefined : sprite;
}

/**
 * Combat was just rebuilt for the ticket, so the lobby copy starts over too:
 * it otherwise only follows damage, heal, revive and down events. Entries are
 * changed in place, because a disconnected player's saved state is this same
 * object. Position and jump state are not part of the fight and stay.
 */
function resetCombatProjection(lobby: Lobby, combat: ModeProfileDeps['combatManager']): void {
  const fighters = combat.getCombatState(lobby.id)?.players;
  for (const [playerId, state] of Object.entries(lobby.playerCombatStates ?? {})) {
    const fresh = fighters?.get(playerId);
    state.hp = fresh?.hp ?? state.maxHp;
    state.maxHp = fresh?.maxHp ?? state.maxHp;
    state.isDowned = fresh?.isDowned ?? false;
    delete state.reviveEndsAt;
    delete state.revivedBy;
    delete state.lastDamagedBy;
  }
}

export function createBattleProfile(deps: ModeProfileDeps): GameModeProfile {
  return {
    id: 'battle',
    getEstimationRules: () => BATTLE_ESTIMATION_RULES,
    usesCombat: true,
    awardsTicketItems: true,
    // Round start: first boss (or a missing one) + live combat for the ticket.
    onRoundBegin: (lobby, ticketIndex) => {
      // D-22: the spectator damage/heal modifier counts from the current ticket's start.
      lobby.battleModifier = 0;
      lobby.battleStartTime = Date.now();
      if (ticketIndex === 0 || !lobby.boss) {
        const lastCompleted = lobby.completedTickets?.[lobby.completedTickets.length - 1];
        lobby.boss = createBossFromTickets(
          lobby.tickets.slice(ticketIndex),
          deps.countActiveParticipants(lobby),
          {
            ticketNumber: upcomingTicketNumber(lobby),
            previousSprite: lobby.boss?.sprite ?? lastCompleted?.bossSprite,
          },
        );
      }
      const newBoss = unmetBossSprite(lobby);
      const introMs = newBoss ? BOSS_INTRO_MS : 0;
      initializeCombatForTicket(lobby, ticketIndex, deps.combatManager, { holdMs: introMs });
      resetCombatProjection(lobby, deps.combatManager);
      if (!newBoss) return;
      lobby.seenBossIntros = [...(lobby.seenBossIntros ?? []), newBoss];
      return { introMs };
    },
    // Ticket close: defeat the boss; pre-create the next one when a ticket remains.
    onTicketClosed: (lobby, { hasNext }) => {
      if (lobby.boss) {
        lobby.boss.currentHealth = 0;
        lobby.boss.defeated = true;
      }
      if (hasNext) {
        lobby.boss = createBossFromTickets(
          lobby.tickets.slice(lobby.completedTickets.length),
          deps.countActiveParticipants(lobby),
          { ticketNumber: upcomingTicketNumber(lobby), previousSprite: lobby.boss?.sprite },
        );
      }
    },
  };
}
