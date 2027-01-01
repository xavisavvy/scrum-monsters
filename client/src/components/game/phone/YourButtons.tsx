import { Backpack, Lock } from 'lucide-react';
import { useGameState } from '@/lib/stores/useGameState';
import { getItemDisplayInfo } from '@/lib/stores/useItemStore';
import type { ReactNode } from 'react';
import { specialOf, useYourAbilities } from './ActionButtons';
import { ABILITY_ICONS, type AbilityId } from './abilityIcons';
import { NO_ITEMS_HINT, useHeldItems } from './ItemsPanel';
import './phone-actions.css';

function Row({ icon, name, children }: { icon: ReactNode; name: string; children: ReactNode }) {
  return (
    <li className="pa-row">
      <span className="pa-row-icon" aria-hidden="true">{icon}</span>
      <div className="min-w-0">
        <p className="pa-row-name">{name}</p>
        {children}
      </div>
    </li>
  );
}

/** Your abilities, Special and held items, inside TicketDetails. */
export function YourButtons() {
  const avatar = useGameState(s => s.currentPlayer?.avatar);
  const abilities = useYourAbilities(avatar);
  const held = useHeldItems();
  if (!avatar) return null;
  const special = specialOf(avatar);

  return (
    <section>
      <h3 className="pa-heading">Your buttons</h3>
      <p className="pa-hold-hint">You can also hold a button in battle to see this.</p>
      <ul className="pa-list">
        {abilities.map(({ ability, unlocked }) => {
          const Icon = ABILITY_ICONS[ability.id as AbilityId];
          return (
            <Row key={ability.id} icon={<Icon className="h-6 w-6" />} name={ability.name}>
              <p>{ability.description}</p>
              {!unlocked && (
                <p className="pa-row-lock">
                  <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Locked until {ability.tier}
                </p>
              )}
            </Row>
          );
        })}
        <Row icon={<special.Icon className="h-6 w-6" />} name={special.name}>
          <p>{special.description}</p>
        </Row>
        {held.map(([itemType, count]) => {
          const { name, icon, description } = getItemDisplayInfo(itemType);
          return (
            <Row key={itemType} icon={icon} name={`${name} x${count}`}>
              <p>{description}</p>
            </Row>
          );
        })}
        {held.length === 0 && (
          <Row icon={<Backpack className="h-6 w-6" />} name="Items">
            <p>{NO_ITEMS_HINT}</p>
          </Row>
        )}
      </ul>
    </section>
  );
}
