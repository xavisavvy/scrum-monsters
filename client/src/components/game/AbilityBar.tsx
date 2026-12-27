import React, { useEffect, useState } from 'react';
import { CLASS_ABILITY_CONFIGS } from '@shared/abilityTypes';
import { MasteryTier } from '@shared/classMasteryTypes';
import { AbilityButton } from './AbilityButton';
import { DevClassXPGrant } from './DevClassXPGrant';
import { EmptyState } from '@/components/ui/EmptyState';
import { useGameState } from '@/lib/stores/useGameState';
import { useAbilities } from '@/lib/stores/useAbilities';
import { useClassMastery } from '@/lib/stores/useClassMastery';
import { useOwnEffect } from '@/lib/hooks/useOwnEffect';
import { EFFECT_UI } from '@/lib/bossMechanicsUi';

/** Holds the sentence from when the effect started, so it is spoken once and not every second. */
export function useSpokenOnce(active: boolean, sentence: string): string {
  const [spoken, setSpoken] = useState('');
  useEffect(() => {
    setSpoken(prev => (active ? prev || sentence : ''));
  }, [active, sentence]);
  return spoken;
}

export function AbilityBar() {
  const { currentPlayer, currentLobby } = useGameState();
  const { activateAbility, pendingAbility } = useAbilities();
  const { getMasteryForClass } = useClassMastery();
  const silenced = useOwnEffect('silenced');
  const drained = useOwnEffect('drained');
  const silencedMessage = useSpokenOnce(
    silenced.active,
    `You are silenced. Abilities unlock in ${silenced.secondsLeft} seconds.`,
  );
  const drainedMessage = useSpokenOnce(
    drained.active,
    `You are drained. ${drained.percent}% less damage for ${drained.secondsLeft} seconds.`,
  );

  // Only show during battle phase
  if (!currentLobby || currentLobby.gamePhase !== 'battle') return null;
  if (!currentPlayer?.avatar) return null;

  const playerClass = currentPlayer.avatar;
  const config = CLASS_ABILITY_CONFIGS[playerClass];
  if (!config) {
    return (
      <EmptyState
        icon="🔮"
        title="No Abilities"
        message="This class has no special abilities yet"
      />
    );
  }

  // Get mastery tier for unlock checks
  const masteryData = getMasteryForClass(playerClass);
  const currentTier = masteryData?.currentTier ?? 'Novice';

  // Check which abilities are unlocked
  const isTierAtLeast = (required: MasteryTier): boolean => {
    const tiers: MasteryTier[] = ['Novice', 'Expert', 'Master'];
    return tiers.indexOf(currentTier) >= tiers.indexOf(required);
  };

  const handleActivate = (abilityId: string) => {
    activateAbility(abilityId);
  };

  return (
    <div className="flex gap-2 items-center" data-hint-target="ability-bar">
      <div className="relative flex gap-2">
        <AbilityButton
          ability={config.ability_1}
          isUnlocked={isTierAtLeast(config.ability_1.tier)}
          requiredTier={config.ability_1.tier}
          onActivate={handleActivate}
          disabled={pendingAbility !== null}
          silencedSeconds={silenced.secondsLeft}
        />
        <AbilityButton
          ability={config.ability_2}
          isUnlocked={isTierAtLeast(config.ability_2.tier)}
          requiredTier={config.ability_2.tier}
          onActivate={handleActivate}
          disabled={pendingAbility !== null}
          silencedSeconds={silenced.secondsLeft}
        />
        {/* Sits in the gap under the buttons, so nothing moves. */}
        {silenced.active && (
          <span
            className="absolute top-full inset-x-0 text-center whitespace-nowrap text-xs leading-4"
            style={{ color: EFFECT_UI.silenced.color }}
          >
            {EFFECT_UI.silenced.caption(silenced.secondsLeft)}
          </span>
        )}
      </div>
      <DevClassXPGrant />
      <span role="status" className="sr-only">{silencedMessage}</span>
      <span role="status" className="sr-only">{drainedMessage}</span>
    </div>
  );
}
