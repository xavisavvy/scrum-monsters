import { useEffect, useRef } from 'react';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useReviveByTap } from '@/lib/hooks/useReviveByTap';
import { useGameState } from '@/lib/stores/useGameState';
import { PlayerChipName } from '../PlayerChipName';
import type { HeroState } from './heroLineSlots';

export interface ListedHero {
  id: string;
  name: string;
  state: HeroState;
}

function Condition({ hero }: { hero: ListedHero }) {
  const hp = useGameState(s => s.currentLobby?.playerCombatStates?.[hero.id]?.hp ?? 100);
  const maxHp = useGameState(s => s.currentLobby?.playerCombatStates?.[hero.id]?.maxHp ?? 100);
  const tag = useReviveByTap(hero.id, hero.name);
  if (hero.state === 'downed') {
    return tag.canRevive ? (
      <button type="button" className="ph-list-revive phone-focus" aria-label={`Revive ${hero.name}`} onClick={tag.revive}>
        Revive
      </button>
    ) : (
      <span className="ph-tag ph-tag-down">{tag.text}</span>
    );
  }
  if (hero.state === 'out') return <span className="ph-tag ph-tag-out">Out</span>;
  return <span className="ph-list-hp">{`${hp} of ${maxHp} HP`}</span>;
}

/** Every player, for those the line has no room for. */
export function EveryoneList({ open, onOpenChange, heroes }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  heroes: ListedHero[];
}) {
  const gamePhase = useGameState(s => s.currentLobby?.gamePhase);
  const shownPhase = useRef(gamePhase);
  useEffect(() => {
    if (shownPhase.current === gamePhase) return;
    shownPhase.current = gamePhase;
    onOpenChange(false);
  }, [gamePhase, onOpenChange]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Party</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <ul className="ph-list">
            {heroes.map(hero => (
              <li key={hero.id} data-testid="party-row">
                <PlayerChipName name={hero.name} className="min-w-0" />
                <Condition hero={hero} />
              </li>
            ))}
          </ul>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
