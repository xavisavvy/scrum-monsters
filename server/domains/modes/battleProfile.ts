import { createBossFromTickets, initializeCombatForTicket } from '../../bossFactory';
import { BATTLE_ESTIMATION_RULES } from './estimationRules';
import type { GameModeProfile, ModeProfileDeps } from './index';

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
        lobby.boss = createBossFromTickets(
          lobby.tickets.slice(ticketIndex),
          deps.countActiveParticipants(lobby),
        );
      }
      initializeCombatForTicket(lobby, ticketIndex, deps.combatManager);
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
        );
      }
    },
  };
}
