import React, { useState } from 'react';
import { useGameState } from '@/lib/stores/useGameState';
import { useCanPerform } from '@/lib/permissions';
import { useWebSocket } from '@/lib/stores/useWebSocket';

import { RetroButton } from '@/components/ui/retro-button';
import { AVATAR_CLASSES } from '@/lib/gameTypes';
import { getAvatarImage } from '@/lib/avatarImages';
import { AbandonQuestModal } from './AbandonQuestModal';
import { NudgeButton } from './Nudge';
import { XPBar } from './XPBar';
import { HealthBar } from '@/components/ui/HealthBar';
import { HelpMenu } from '@/components/tutorial/HelpMenu';

// Abandon Quest is only offered while a battle is in progress; the end screens own their own buttons.
const ABANDON_PHASES = new Set(['battle', 'scoring', 'reveal', 'discussion']);

export function PlayerHUD() {
  // Narrow selectors: the HUD must not re-render on boss HP / animation updates.
  const currentPlayer = useGameState(s => s.currentPlayer);
  const hasLobby = useGameState(s => s.currentLobby !== null);
  const gamePhase = useGameState(s => s.currentLobby?.gamePhase);
  const combatState = useGameState(s =>
    s.currentPlayer?.id ? s.currentLobby?.playerCombatStates?.[s.currentPlayer.id] : undefined,
  );
  const completedCount = useGameState(s =>
    Array.isArray(s.currentLobby?.completedTickets) ? s.currentLobby.completedTickets.length : 0,
  );
  const ticketCount = useGameState(s => s.currentLobby?.tickets.length ?? 0);
  const canEndGame = useCanPerform('end_game');
  const emit = useWebSocket(s => s.emit);
  const [showAbandonModal, setShowAbandonModal] = useState(false);

  const handleAbandonQuest = () => {
    setShowAbandonModal(true);
  };

  const handleConfirmAbandon = () => {
    emit('abandon_quest');
  };

  if (!hasLobby || !currentPlayer || !gamePhase) return null;

  // Phase 42-01 (FIX-04): expose player HP bar in HUD during battle.
  const hp = combatState?.hp ?? 100;
  const maxHp = combatState?.maxHp ?? 100;

  const showAbandonButton = canEndGame && ABANDON_PHASES.has(gamePhase);

  return (
    <div className="player-hud" data-hint-target="player-hud">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 sm:flex-nowrap">
        {/* Player Info */}
        <div className="flex min-w-0 flex-1 items-center gap-3 sm:flex-initial sm:gap-4" data-hint-target="player-info">
          {(() => {
            const avatarImage = getAvatarImage(currentPlayer.avatar);
            if (avatarImage) {
              return (
                <div className="h-10 w-10 shrink-0 rounded border-2 sm:h-12 sm:w-12 border-gray-400 overflow-hidden">
                  <img
                    src={avatarImage}
                    alt={currentPlayer.avatar}
                    className="w-full h-full object-cover"
                    style={{ imageRendering: 'pixelated' }}
                  />
                </div>
              );
            }
            
            // Fallback for classes without images
            return (
              <div
                className="h-10 w-10 shrink-0 rounded border-2 sm:h-12 sm:w-12 border-gray-400 flex items-center justify-center"
                style={{ backgroundColor: AVATAR_CLASSES[currentPlayer.avatar]?.color || '#666' }}
              >
                <span className="text-xl font-bold text-white">
                  {currentPlayer.avatar.charAt(0).toUpperCase()}
                </span>
              </div>
            );
          })()}
          
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-bold sm:text-base">{currentPlayer.name}</div>
            <div className="truncate text-xs text-gray-400 sm:text-sm">
              {AVATAR_CLASSES[currentPlayer.avatar]?.name} • {currentPlayer.team}
            </div>
            {gamePhase !== 'lobby' && gamePhase !== 'avatar_selection' && (
              <div className="mt-1">
                <XPBar />
              </div>
            )}
            {gamePhase === 'battle' && combatState && (
              <div className="mt-1 w-full max-w-48 lg:w-48">
                <HealthBar value={hp} max={maxHp} size="sm" showValue label="Player HP" />
              </div>
            )}
          </div>
        </div>

        {/* Game Info */}
        <div className="order-last w-full text-center sm:order-none sm:w-auto">
          <div className="sr-only text-sm text-gray-400 sm:not-sr-only">Battle Progress</div>
          <div className="text-xs font-bold sm:text-base">
            {completedCount} / {ticketCount} Objectives
          </div>
        </div>

        {/* Host Controls */}
        <div className="flex shrink-0 items-center gap-2">
          <HelpMenu />
          {/* Below 1024px only the bell and the number fit. */}
          {gamePhase === 'battle' && <NudgeButton className="max-lg:[&_.nudge-word]:hidden" />}
          {showAbandonButton && (
            <RetroButton
              onClick={handleAbandonQuest}
              variant="primary"
              size="sm"
              className="max-w-[7.5rem] border-red-500 bg-red-600 hover:bg-red-700 sm:max-w-none"
            >
              Abandon Quest
            </RetroButton>
          )}
          
          {canEndGame && (
            <div className="hidden text-xs text-yellow-400 sm:block">
              HOST
            </div>
          )}
        </div>
      </div>

      {/* Abandon Quest Modal */}
      <AbandonQuestModal
        isOpen={showAbandonModal}
        onClose={() => setShowAbandonModal(false)}
        onConfirm={handleConfirmAbandon}
      />
    </div>
  );
}
