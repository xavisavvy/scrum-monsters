import { useEffect, useRef, useState, type ReactNode } from 'react';
import { HeartPulse, Lock, Star } from 'lucide-react';
import { CLASS_ABILITY_CONFIGS, type AbilityDefinition } from '@shared/abilityTypes';
import type { MasteryTier } from '@shared/classMasteryTypes';
import type { ItemType } from '@shared/itemTypes';
import { useOwnEffect } from '@/lib/hooks/useOwnEffect';
import { useSpecialAttack } from '@/lib/hooks/useSpecialAttack';
import { useAbilities } from '@/lib/stores/useAbilities';
import { useAudio } from '@/lib/stores/useAudio';
import { useClassMastery } from '@/lib/stores/useClassMastery';
import { useGameState } from '@/lib/stores/useGameState';
import { getItemDisplayInfo, useItemStore } from '@/lib/stores/useItemStore';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import type { AvatarClass } from '@/lib/gameTypes';
import { AbilityButton, RoundButton } from '../AbilityButton';
import { useSpokenOnce } from '../AbilityBar';
import './phone-actions.css';

const CAPTION_MS = 1500;
/** The length of useSpecialAttack's cooldown, for the sweep. */
const SPECIAL_COOLDOWN_MS = 5000;
const TIERS: MasteryTier[] = ['Novice', 'Expert', 'Master'];
export const ITEM_TYPES: ItemType[] = ['heal_potion', 'damage_boost', 'shield'];

/** Your class's two abilities, with whether your mastery has unlocked each. */
export function useYourAbilities(avatar: AvatarClass | undefined) {
  const tier = useClassMastery(s => (avatar && s.getMasteryForClass(avatar)?.currentTier) || 'Novice');
  const config = avatar ? CLASS_ABILITY_CONFIGS[avatar] : undefined;
  const abilities: AbilityDefinition[] = config ? [config.ability_1, config.ability_2] : [];
  return abilities.map(ability => ({
    ability,
    unlocked: TIERS.indexOf(tier) >= TIERS.indexOf(ability.tier),
  }));
}

/** The Cleric's special heals the party; everyone else's attacks. */
export function specialOf(avatar: AvatarClass) {
  return avatar === 'cleric'
    ? { name: 'Heal party', Icon: HeartPulse, description: 'Heals your whole party. 5 second cooldown.' }
    : { name: 'Special attack', Icon: Star, description: 'Hits the boss. 5 second cooldown.' };
}

/** What a held button's tooltip says. */
interface Tip {
  name: string;
  description: string;
  lockedUntil?: MasteryTier;
}

interface ButtonProps {
  onPress: (name: string) => void;
  onTip: (tip: Tip | null) => void;
}

function SpecialButton({ avatar, onPress, onTip }: ButtonProps & { avatar: AvatarClass }) {
  const emit = useWebSocket(s => s.emit);
  const playHit = useAudio(s => s.playHit);
  // No findReviveTarget: phones revive from the hero line, never by distance.
  const { cooldownMs, use } = useSpecialAttack({ avatar, emit, playHit });
  const silenced = useOwnEffect('silenced');
  // Silence blocks the Cleric's heal only (Phase 59 D-08).
  const silencedSeconds = avatar === 'cleric' ? silenced.secondsLeft : 0;
  const cooling = cooldownMs > 0;
  const { name, Icon, description } = specialOf(avatar);
  const disabled = cooling || silencedSeconds > 0;

  return (
    <RoundButton
      label={silencedSeconds > 0 ? `${name}. Silenced, ${silencedSeconds}s left` : name}
      borderColor={avatar === 'cleric' ? 'border-green-500/80' : 'border-yellow-400/80'}
      disabled={disabled}
      onClick={() => {
        onPress(name);
        if (!disabled) use();
      }}
      onHold={held => onTip(held ? { name, description } : null)}
      silencedSeconds={silencedSeconds}
      cooldown={cooling
        ? { progress: 100 - (cooldownMs / SPECIAL_COOLDOWN_MS) * 100, remainingMs: cooldownMs }
        : null}
    >
      <Icon className="h-6 w-6" aria-hidden="true" />
    </RoundButton>
  );
}

function ItemButtons({ onPress, onTip }: ButtonProps) {
  const inventory = useItemStore(s => s.inventory);
  const pendingItem = useItemStore(s => s.pendingItem);
  const sendItem = useItemStore(s => s.useItem);

  return ITEM_TYPES.map(itemType => {
    const count = inventory.get(itemType) ?? 0;
    const { name, icon, description } = getItemDisplayInfo(itemType);
    const disabled = count === 0 || pendingItem === itemType;
    return (
      <RoundButton
        key={itemType}
        label={`${name}, ${count} left`}
        borderColor={ITEM_BORDERS[itemType]}
        disabled={disabled}
        onClick={() => {
          onPress(name);
          if (!disabled) sendItem(itemType);
        }}
        onHold={held => onTip(held ? { name, description } : null)}
      >
        <span className="pa-item-icon" aria-hidden="true">{icon}</span>
        <span className="pa-item-count" aria-hidden="true">x{count}</span>
      </RoundButton>
    );
  });
}

// Whole class names, so Tailwind finds them.
const ITEM_BORDERS: Record<ItemType, string> = {
  heal_potion: 'border-green-500/80',
  damage_boost: 'border-red-500/80',
  shield: 'border-blue-500/80',
  bomb: 'border-[#FB923C]/80',
  revive_token: 'border-[#FACC15]/80',
  cold_brew: 'border-[#E7D3B8]/80',
  cleanse: 'border-[#F0ABFC]/80',
};

/** The name of the button you pressed last, for a moment. */
function useCaption(): [string, (name: string) => void] {
  const [caption, setCaption] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = (name: string) => {
    clearTimeout(timer.current);
    setCaption(name);
    timer.current = setTimeout(() => setCaption(''), CAPTION_MS);
  };
  return [caption, show];
}

/**
 * Abilities, Special and items. Shown only once you have voted. Always six
 * buttons in the same places: a row upright, a 3 by 2 grid sideways. Its box
 * already has the 8px side padding. Holding a button shows what it does.
 */
export function ActionButtons() {
  const avatar = useGameState(s => s.currentPlayer?.avatar);
  const team = useGameState(s => s.currentPlayer?.team);
  const gamePhase = useGameState(s => s.currentLobby?.gamePhase);
  const activateAbility = useAbilities(s => s.activateAbility);
  const pendingAbility = useAbilities(s => s.pendingAbility);
  const abilities = useYourAbilities(avatar);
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
  const [caption, showCaption] = useCaption();
  const [tip, setTip] = useState<Tip | null>(null);

  if (!avatar || team === 'spectators' || gamePhase !== 'battle') return null;

  const group = (hint: string, children: ReactNode) => (
    <div className="pa-group" data-hint-target={hint}>{children}</div>
  );

  return (
    <>
      <div className="pa-actions">
        {tip && (
          <div role="tooltip" className="pa-tip">
            <p className="pa-row-name">{tip.name}</p>
            <p>{tip.description}</p>
            {tip.lockedUntil && (
              <p className="pa-row-lock">
                <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                Locked until {tip.lockedUntil}
              </p>
            )}
          </div>
        )}
        <p className="pa-caption" data-testid="ability-caption">{caption}</p>
        <div className="pa-buttons">
          {group('ability-bar', (
            <>
              {abilities.map(({ ability, unlocked }) => (
                <AbilityButton
                  key={ability.id}
                  variant="round"
                  ability={ability}
                  isUnlocked={unlocked}
                  requiredTier={ability.tier}
                  onActivate={activateAbility}
                  onPress={() => showCaption(ability.name)}
                  onHold={held => setTip(held ? {
                    name: ability.name,
                    description: ability.description,
                    lockedUntil: unlocked ? undefined : ability.tier,
                  } : null)}
                  disabled={pendingAbility !== null}
                  silencedSeconds={silenced.secondsLeft}
                />
              ))}
              <SpecialButton avatar={avatar} onPress={showCaption} onTip={setTip} />
            </>
          ))}
          {group('item-bar', <ItemButtons onPress={showCaption} onTip={setTip} />)}
        </div>
      </div>
      <span role="status" className="sr-only">{silencedMessage}</span>
      <span role="status" className="sr-only">{drainedMessage}</span>
    </>
  );
}
