import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { BattleEmote } from '@/lib/hooks/useBattleEmotes';
import { useGameState } from '@/lib/stores/useGameState';
import { usePhoneArena } from './phoneArena';

/** From a hero's centre to the bottom of its bubble: half the 64px line and a gap. */
const ABOVE_HERO = 36;
const EDGE = 4;
const GAP = 2;

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const overlaps = (a: Box, b: Box) =>
  a.left < b.left + b.width && b.left < a.left + a.width &&
  a.top < b.top + b.height && b.top < a.top + a.height;

/**
 * One bubble per emote, above its hero, or above the `+N` button when the hero is
 * not shown. `message` is another client's free text: React text only.
 */
export function EmoteBubbles({ emotes }: { emotes: Record<string, BattleEmote> }) {
  const arena = usePhoneArena();
  const players = useGameState(s => s.currentLobby?.players);
  const layer = useRef<HTMLDivElement>(null);
  const bubbles = useRef(new Map<string, HTMLDivElement>());
  const [, setTurns] = useState(0);

  // Place again when the screen turns, after the hero line has moved.
  useEffect(() => {
    let frame = 0;
    const onResize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setTurns(n => n + 1));
    };
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const shown = Object.entries(emotes)
    .sort(([, a], [, b]) => a.timestamp - b.timestamp)
    .flatMap(([id, emote]) => {
      const sender = players?.find(p => p.id === id);
      return sender ? [{ id, name: sender.name, message: emote.message }] : [];
    });

  useLayoutEffect(() => {
    const root = layer.current;
    if (!root || bubbles.current.size === 0) return;
    const safe = root.getBoundingClientRect();
    const header = root.closest('.phone-battle')?.querySelector('.pb-header');
    const minTop = Math.max(safe.top, header?.getBoundingClientRect().bottom ?? safe.top);
    const placed: Box[] = [];

    for (const { id } of shown) {
      const element = bubbles.current.get(id);
      if (!element) continue;
      const hero = arena.getHeroCenter(id);
      const name = element.querySelector<HTMLElement>('.pb-emote-name');
      if (name) name.hidden = !!hero;
      const { width, height } = element.getBoundingClientRect();
      const sprite = arena.getSpriteRect();
      const anchor = hero ?? arena.getOverflowCenter() ?? (sprite
        ? { x: sprite.left + sprite.width / 2, y: sprite.bottom }
        : { x: safe.left + safe.width / 2, y: safe.bottom });

      const left = Math.max(safe.left + EDGE, Math.min(anchor.x - width / 2, safe.right - EDGE - width));
      const box = { left, top: Math.max(minTop, anchor.y - ABOVE_HERO - height), width, height };
      // A later bubble moves up past an earlier one, or down when there is no room.
      let hit: Box | undefined;
      while ((hit = placed.find(other => overlaps(box, other))) && hit.top - height - GAP >= minTop) {
        box.top = hit.top - height - GAP;
      }
      while ((hit = placed.find(other => overlaps(box, other)))) {
        box.top = hit.top + hit.height + GAP;
      }
      placed.push(box);
      element.style.left = `${box.left - safe.left}px`;
      element.style.top = `${box.top - safe.top}px`;
    }
  });

  return (
    <div ref={layer} className="pb-emotes">
      {shown.map(({ id, name, message }) => (
        <div
          key={id}
          ref={element => {
            if (element) bubbles.current.set(id, element);
            else bubbles.current.delete(id);
          }}
          className="pb-emote"
          data-testid="emote-bubble"
          data-over-boss=""
        >
          <span className="pb-emote-text">
            <span className="pb-emote-name">{name}: </span>
            {message}
          </span>
        </div>
      ))}
    </div>
  );
}
