import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useReducedMotion } from 'framer-motion';
import { useShallow } from 'zustand/react/shallow';
import type { AvatarClass } from '@/lib/gameTypes';
import { useReviveByTap } from '@/lib/hooks/useReviveByTap';
import { useQuality, QUALITY_BUDGETS } from '@/lib/settings/qualitySettings';
import { useGameState } from '@/lib/stores/useGameState';
import { AvatarDamageNumber } from '../AvatarDamageNumber';
import { BuffIconRow } from '../BuffIconRow';
import { FloatingDamage } from '../FloatingDamage';
import { capDamageNumbers } from '../PlayerCharacter';
import { LevelUpTag } from '../LevelUp';
import { PlayerChipName } from '../PlayerChipName';
import { SpriteRenderer } from '../SpriteRenderer';
import { SLOT_WIDTH, type HeroState } from './heroLineSlots';
import { usePhoneArena } from './phoneArena';

const POPUP_MS = 1000;

export interface HeroPlaceProps {
  playerId: string;
  name: string;
  avatar: AvatarClass;
  width: number;
  /** The 44px band. */
  compact: boolean;
  /** The layout that shows names. */
  named: boolean;
  state: HeroState;
  own: boolean;
  spectator: boolean;
  /** Moves popups inward so words at either end stay on the screen. */
  nudge?: number;
}

/** A popup event that arrived after this hero was drawn, until its float ends. */
function useFresh<T extends { id: string }>(event: T | undefined): [T | undefined, () => void] {
  // Seeded with what is there at mount: the store keeps the entry.
  const seen = useRef(event?.id);
  const [active, setActive] = useState<T>();
  useEffect(() => {
    if (event && event.id !== seen.current) {
      seen.current = event.id;
      setActive(event);
    }
  }, [event]);
  const activeId = active?.id;
  const done = useCallback(() => {
    setActive(current => (current?.id === activeId ? undefined : current));
  }, [activeId]);
  return [active, done];
}

function HeroPopups({ playerId, x }: { playerId: string; x: number }) {
  const [dodge, dodgeDone] = useFresh(useGameState(s => s.dodges[playerId]));
  const [debuff, debuffDone] = useFresh(useGameState(s => s.debuffPopups[playerId]));
  const pending = useGameState(useShallow(s => s.pendingDamageEvents.filter(e => e.playerId === playerId)));
  const [old] = useState(() => new Set(pending.map(e => e.id)));
  const max = useQuality(s => QUALITY_BUDGETS[s.effectiveLevel].maxDamageNumbers);
  const fresh = pending.filter(e => !old.has(e.id));
  const visible = capDamageNumbers(fresh, max);
  const clearPendingDamage = useGameState(s => s.clearPendingDamage);
  // Numbers pushed out by the budget never render, so drop them from the store.
  useEffect(() => {
    for (let i = 0; i < fresh.length - visible.length; i++) clearPendingDamage(fresh[i].id);
  });

  return (
    <div className="ph-popups" data-over-boss="" style={{ left: x }}>
      {visible.map(evt => (
        <AvatarDamageNumber key={evt.id} evt={evt} x={0} y={0} />
      ))}
      {dodge && (
        <FloatingDamage
          key={dodge.id}
          amount={0}
          type="dodge"
          centered
          startPosition={{ x: 0, y: 0 }}
          duration={POPUP_MS}
          onComplete={dodgeDone}
        />
      )}
      {debuff && (
        <FloatingDamage
          key={debuff.id}
          amount={0}
          type={debuff.type}
          centered
          startPosition={{ x: 0, y: 0 }}
          duration={POPUP_MS}
          onComplete={debuffDone}
        />
      )}
    </div>
  );
}

function HealthBar({ playerId, name }: { playerId: string; name: string }) {
  const hp = useGameState(s => s.currentLobby?.playerCombatStates?.[playerId]?.hp ?? 100);
  const maxHp = useGameState(s => s.currentLobby?.playerCombatStates?.[playerId]?.maxHp ?? 100);
  const percent = Math.max(0, Math.min(100, (hp / maxHp) * 100));
  return (
    <div className="ph-hp" role="img" aria-label={`${name}, ${hp} of ${maxHp} HP`}>
      <div
        className="ph-hp-fill"
        style={{
          width: `${percent}%`,
          background: percent > 60 ? '#22c55e' : percent > 30 ? '#eab308' : '#ef4444',
        }}
      />
    </div>
  );
}

/** One hero in the phone's line: sprite, HP, name, status icons and popups. */
export const HeroPlace = memo(function HeroPlace({
  playerId, name, avatar, width, compact, named, state, own, spectator, nudge = 0,
}: HeroPlaceProps) {
  const arena = usePhoneArena();
  const placeRef = useRef<HTMLDivElement | null>(null);
  const register = useCallback(
    (element: HTMLDivElement | null) => {
      placeRef.current = element;
      arena.registerHero(playerId, element);
    },
    [arena, playerId],
  );
  // With `Revive` on its tag the whole place is a button (D-09).
  const tag = useReviveByTap(playerId, name);
  const tappable = state === 'downed' && tag.canRevive;
  const wasTappable = useRef(tappable);
  useLayoutEffect(() => {
    // A button that stops being one must not drop focus to the page.
    const place = placeRef.current;
    if (wasTappable.current && !tappable && place && document.activeElement === place) {
      place.closest<HTMLElement>('[data-testid="hero-line"]')?.focus();
    }
    wasTappable.current = tappable;
  }, [tappable]);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (!event.repeat) tag.revive();
  };
  const prefersReduced = useReducedMotion();
  const animations = useQuality(s => s.animations);
  const pulse = tappable && !prefersReduced && animations !== 'reduced';
  const down = state === 'downed';
  const out = state === 'out';
  // The name row is for standing heroes; `Down` and `Out` take it over.
  const showName = named && state === 'standing';
  // A downed hero with a wide place gets the large sprite in slots too.
  const large = named || (down && !compact && width > SLOT_WIDTH);
  const look = `${large ? 'ph-named' : 'ph-standing'}${compact ? ' ph-compact' : ''}`;

  return (
    <div
      ref={register}
      data-testid="hero-place"
      data-player-id={playerId}
      data-state={state}
      className={`ph-place ${look}${own && !showName ? ' ph-own-mark' : ''}${spectator ? ' ph-spectator' : ''}${tappable ? ' ph-tappable phone-focus' : ''}`}
      style={{ width }}
      // One element either way, so the hero is not drawn anew when the tag changes.
      role={tappable ? 'button' : undefined}
      aria-label={tappable ? `Revive ${name}` : undefined}
      tabIndex={tappable ? 0 : -1}
      onClick={tappable ? tag.revive : undefined}
      onKeyDown={tappable ? onKeyDown : undefined}
    >
      <div className="ph-sprite">
        <div className="ph-clip">
          <div className="ph-scale">
            <SpriteRenderer avatarClass={avatar} animation={down || out ? 'death' : 'idle'} />
          </div>
        </div>
        <div className="ph-icons">
          <BuffIconRow targetKey={playerId} size={16} max={2} hide={own ? 'silenced' : undefined} />
        </div>
      </div>
      {state === 'standing' && <HealthBar playerId={playerId} name={name} />}
      {showName && (
        <div className={`ph-name${own ? ' ph-own-name' : ''}`}>
          <PlayerChipName name={name} className="min-w-0" />
        </div>
      )}
      {down && tag.percent !== null && (
        <div className="ph-channel" aria-hidden="true">
          <div style={{ width: `${tag.percent}%` }} />
        </div>
      )}
      {(down || out) && (
        <div
          className={`ph-tag ${down ? 'ph-tag-down' : 'ph-tag-out'}${tag.percent !== null && down ? ' ph-tag-healing' : ''}${pulse ? ' ph-pulse' : ''}`}
        >
          <span className="sr-only">{`${name} is `}</span>
          {down ? tag.text : 'Out'}
        </div>
      )}
      <HeroPopups playerId={playerId} x={width / 2 + nudge} />
      {own && (
        <div className="ph-popups" style={{ left: width / 2 + nudge }}>
          <LevelUpTag />
        </div>
      )}
    </div>
  );
});
