import { createContext, useContext, type MutableRefObject } from 'react';
import { useGameState } from '@/lib/stores/useGameState';
import type { useVoteSubmission } from '@/lib/hooks/useVoteSubmission';

/*
 * What the parts of the phone battle share. PhoneBattle creates one arena and
 * it stays the same object for its whole life, so reading it never renders
 * anything again. All coordinates are viewport pixels.
 */

/** PhoneBattle's one vote state, handed to every part that shows it. */
export type PhoneVote = ReturnType<typeof useVoteSubmission>;

export interface Point {
  x: number;
  y: number;
}

export interface PhoneArena {
  /** The boss sprite box. PhoneBossArea sets it. */
  spriteBoxRef: MutableRefObject<HTMLElement | null>;
  /** null unregisters. */
  registerHero(playerId: string, element: HTMLElement | null): void;
  getHeroCenter(playerId: string): Point | null;
  /** The `+N` button, which stands for every hero not shown. null unregisters. */
  registerOverflow(element: HTMLElement | null): void;
  getOverflowCenter(): Point | null;
  /** Your hero's centre, or the bottom middle of the sprite box. */
  getOwnCenter(): Point;
  getSpriteRect(): DOMRect | null;
  /** PhoneCombat sets it, PhoneBossArea calls it with the tapped point. */
  onSpriteTap: MutableRefObject<(point: Point) => void>;
  /** PhoneCombat sets it, BattleMenu calls it. */
  sendEmote: MutableRefObject<(message: string) => void>;
  openTicketDetails(): void;
}

function centerOf(element: HTMLElement): Point {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2 };
}

export function createPhoneArena(openTicketDetails: () => void): PhoneArena {
  const heroes = new Map<string, HTMLElement>();
  let overflow: HTMLElement | null = null;
  const spriteBoxRef: PhoneArena['spriteBoxRef'] = { current: null };

  const getHeroCenter = (playerId: string) => {
    const element = heroes.get(playerId);
    return element ? centerOf(element) : null;
  };
  const getSpriteRect = () => spriteBoxRef.current?.getBoundingClientRect() ?? null;

  return {
    spriteBoxRef,
    registerHero(playerId, element) {
      if (element) heroes.set(playerId, element);
      else heroes.delete(playerId);
    },
    getHeroCenter,
    registerOverflow(element) {
      overflow = element;
    },
    getOverflowCenter: () => (overflow ? centerOf(overflow) : null),
    getOwnCenter() {
      const own = getHeroCenter(useGameState.getState().currentPlayer?.id ?? '');
      if (own) return own;
      const box = getSpriteRect();
      if (box) return { x: box.left + box.width / 2, y: box.bottom };
      return { x: window.innerWidth / 2, y: window.innerHeight };
    },
    getSpriteRect,
    onSpriteTap: { current: () => {} },
    sendEmote: { current: () => {} },
    openTicketDetails,
  };
}

export const PhoneArenaContext = createContext<PhoneArena | null>(null);

export function usePhoneArena(): PhoneArena {
  const arena = useContext(PhoneArenaContext);
  if (!arena) throw new Error('usePhoneArena must be used inside PhoneBattle');
  return arena;
}

/* The fixed place desktop screens draw a phone hero at, in world percent. */
export const PHONE_HERO_LEFT = 32;
export const PHONE_HERO_SPACING = 4;
export const PHONE_HERO_BOTTOM = 18;

/** `index` is the player's place in lobby.players. */
export function phoneHeroSpot(index: number): Point {
  return { x: PHONE_HERO_LEFT + PHONE_HERO_SPACING * (index % 10), y: PHONE_HERO_BOTTOM };
}
