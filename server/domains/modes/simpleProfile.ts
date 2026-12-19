import { simpleEstimationRules } from './estimationRules';
import type { GameModeProfile, ModeProfileDeps } from './index';

export function createSimpleProfile(deps: ModeProfileDeps): GameModeProfile {
  return {
    id: 'simple',
    getEstimationRules: (lobby) => simpleEstimationRules(lobby),
    usesCombat: false,
    awardsTicketItems: false,
    // Round start creates no boss and no combat. It wipes any combat left over
    // from an earlier Battle game so its timers cannot wake up (SIMPLE-02).
    onRoundBegin: (lobby) => {
      deps.combatManager.cleanupLobby(lobby.id);
      lobby.boss = undefined;
    },
    // No boss to defeat in Simple.
    onTicketClosed: () => {},
  };
}
