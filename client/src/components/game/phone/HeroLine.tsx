import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AvatarClass } from '@/lib/gameTypes';
import { usePhoneHeroPosition } from '@/lib/hooks/usePhoneHeroPosition';
import { useGameState } from '@/lib/stores/useGameState';
import { EveryoneList } from './EveryoneList';
import { HeroPlace } from './HeroPlace';
import { layoutHeroLine, SLOT_WIDTH, type HeroState } from './heroLineSlots';
import { usePhoneArena } from './phoneArena';
import './phone-heroes.css';

interface Hero {
  id: string;
  name: string;
  avatar: AvatarClass;
  spectator: boolean;
  state: HeroState;
}

/** Half the widest popup word, "LEVEL UP!" at 12px. */
const POPUP_HALF = 56;
/** The side padding .pb-heroes adds around the line. */
const LINE_PADDING = 8;

/**
 * The players in lobby order. Ids, names, classes and down states only, so a hit
 * renders nothing here; each place reads its own HP.
 */
function useHeroes(): Hero[] {
  const key = useGameState(s => {
    const states = s.currentLobby?.playerCombatStates;
    return JSON.stringify((s.currentLobby?.players ?? []).map(p => [
      p.id, p.name, p.avatar, p.team === 'spectators',
      states?.[p.id]?.isDowned ? 1 : 0, states?.[p.id]?.reviveEndsAt ?? null,
    ]));
  });
  const [tick, setTick] = useState(0);

  const { heroes, nextOut } = useMemo(() => {
    const now = Date.now();
    let next = Infinity;
    const list = (JSON.parse(key) as [string, string, AvatarClass, boolean, 0 | 1, number | null][])
      .map(([id, name, avatar, spectator, isDowned, reviveEndsAt]): Hero => {
        let state: HeroState = 'standing';
        if (isDowned) {
          state = reviveEndsAt !== null && reviveEndsAt <= now ? 'out' : 'downed';
          if (state === 'downed' && reviveEndsAt !== null) next = Math.min(next, reviveEndsAt);
        }
        return { id, name, avatar, spectator, state };
      });
    return { heroes: list, nextOut: next };
    // `tick` re-reads the clock when a revive window ends; no event says so.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick]);

  useEffect(() => {
    if (nextOut === Infinity) return;
    const id = setTimeout(() => setTick(t => t + 1), Math.max(0, nextOut - Date.now()));
    return () => clearTimeout(id);
  }, [nextOut]);

  return heroes;
}

/**
 * The line of heroes below the boss. Its box is 64px tall (44px compact) and
 * .pb-heroes already has the 8px side padding, so its own width is W.
 */
export function HeroLine() {
  const arena = usePhoneArena();
  const ownId = useGameState(s => s.currentPlayer?.id) ?? '';
  const heroes = useHeroes();
  const [listOpen, setListOpen] = useState(false);
  // Who is being revived, one line each, so screen readers hear a name once.
  // Here and not in the places: a hero behind `+N` has none.
  const reviving = useGameState(s => JSON.stringify(
    Object.keys(s.revivalSessions).flatMap(id => {
      const player = s.currentLobby?.players.find(p => p.id === id);
      return player && s.currentLobby?.playerCombatStates?.[id]?.isDowned ? [[id, player.name]] : [];
    }),
  ));
  // Desktop players see this hero where the fixed spot puts it.
  usePhoneHeroPosition();

  const lineRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const line = lineRef.current;
    if (!line) return;
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = line;
      setSize(old => (old.width === width && old.height === height ? old : { width, height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(line);
    return () => observer.disconnect();
  }, []);

  const registerOverflow = useCallback(
    (element: HTMLButtonElement | null) => arena.registerOverflow(element),
    [arena],
  );

  const compact = size.height < 64;
  const layout = size.width > 0
    ? layoutHeroLine({ players: heroes, ownId, width: size.width, compact })
    : null;

  const byId = new Map(heroes.map(h => [h.id, h]));
  const used = layout
    ? layout.places.reduce((sum, p) => sum + p.width, 0) + (layout.hidden > 0 ? SLOT_WIDTH : 0)
    : 0;
  const screen = size.width + 2 * LINE_PADDING;
  let left = LINE_PADDING + (size.width - used) / 2;

  return (
    // Focusable by script only: a revived hero's button hands its focus here.
    <div ref={lineRef} data-testid="hero-line" className="ph-line phone-focus" tabIndex={-1}>
      <div className="sr-only" aria-live="polite">
        {(JSON.parse(reviving) as [string, string][]).map(([id, name]) => (
          <p key={id}>{`Reviving ${name}`}</p>
        ))}
      </div>
      {layout?.places.map(({ id, width }) => {
        const hero = byId.get(id)!;
        const centre = left + width / 2;
        left += width;
        return (
          <HeroPlace
            key={id}
            playerId={id}
            name={hero.name}
            avatar={hero.avatar}
            state={hero.state}
            spectator={hero.spectator}
            own={id === ownId}
            width={width}
            compact={compact}
            named={layout.mode === 'named'}
            nudge={Math.max(0, POPUP_HALF - centre) - Math.max(0, centre - (screen - POPUP_HALF))}
          />
        );
      })}
      {layout !== null && layout.hidden > 0 && (
        <button
          type="button"
          ref={registerOverflow}
          data-testid="hero-overflow"
          className="ph-more phone-focus"
          aria-label={`${layout.hidden} more ${layout.hidden === 1 ? 'player' : 'players'}. Show everyone`}
          onClick={() => setListOpen(true)}
        >
          +{layout.hidden}
        </button>
      )}
      <EveryoneList open={listOpen} onOpenChange={setListOpen} heroes={heroes} />
    </div>
  );
}
