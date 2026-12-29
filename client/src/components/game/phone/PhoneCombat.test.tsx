import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Projectile } from '@/components/game/PlayerCharacter';
import { useGameState } from '@/lib/stores/useGameState';
import { createPhoneArena, PhoneArenaContext } from './phoneArena';
import { PhoneCombat } from './PhoneCombat';

const emit = vi.hoisted(() => vi.fn());
const playHit = vi.hoisted(() => vi.fn());
const socket = vi.hoisted(() => {
  const listeners = new Map<string, Set<(data: unknown) => void>>();
  return {
    listeners,
    on: (event: string, fn: (data: unknown) => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(fn);
    },
    off: (event: string, fn: (data: unknown) => void) => {
      listeners.get(event)?.delete(fn);
    },
    fire: (event: string, data: unknown) => listeners.get(event)?.forEach(fn => fn(data)),
  };
});
vi.mock('@/lib/stores/useWebSocket', () => {
  const state = { emit, socket };
  const useWebSocket = (select: (s: typeof state) => unknown) => select(state);
  useWebSocket.getState = () => state;
  return { useWebSocket };
});
vi.mock('@/lib/stores/useAudio', () => ({
  useAudio: (select: (s: { playHit: () => void }) => unknown) => select({ playHit }),
}));

/** Stands in for the flight: the test lands a shot by hand. */
const layers = vi.hoisted(
  () => ({}) as Record<string, { projectiles: Projectile[]; land: (p: Projectile) => void }>,
);
vi.mock('../ProjectileSystem', () => ({
  ProjectileSystem: (props: {
    kind: string;
    projectiles: Projectile[];
    onProjectileComplete: (p: Projectile) => void;
  }) => {
    layers[props.kind] = { projectiles: props.projectiles, land: props.onProjectileComplete };
    return null;
  },
}));

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

/** The boss area of a phone held sideways (667x375): the left half. */
const SIDEWAYS = rect(0, 88, 333, 175);

function seed({ phase = 'battle', team = 'developers', downed = false } = {}) {
  const me = { id: 'p1', name: 'Me', team, avatar: 'wizard' };
  const other = { id: 'p2', name: 'Mia', team: 'developers', avatar: 'warrior' };
  useGameState.setState({
    attackAnimations: [],
    currentPlayer: me as any,
    currentLobby: {
      id: 'L1',
      gamePhase: phase,
      players: [other, me],
      playerCombatStates: { p1: { isDowned: downed } },
    } as any,
  });
}

function show(box: DOMRect = SIDEWAYS) {
  const arena = createPhoneArena(() => {});
  const sprite = document.createElement('div');
  let current = box;
  sprite.getBoundingClientRect = () => current;
  arena.spriteBoxRef.current = sprite;
  const view = render(
    <PhoneArenaContext.Provider value={arena}>
      <PhoneCombat />
    </PhoneArenaContext.Provider>,
  );
  const tap = (x: number, y: number) => act(() => arena.onSpriteTap.current({ x, y }));
  const turn = (next: DOMRect) => {
    current = next;
  };
  return { arena, tap, turn, ...view };
}

const land = (kind = 'own', index = 0) =>
  act(() => layers[kind].land(layers[kind].projectiles[index]));
const sent = (event: string) => emit.mock.calls.filter(([name]) => name === event).map(([, data]) => data);

beforeEach(() => {
  emit.mockClear();
  playHit.mockClear();
  socket.listeners.clear();
});

describe('PhoneCombat taps', () => {
  it('sends the shot at once and one attack when it lands, on a sideways phone', () => {
    seed();
    const { tap } = show();
    tap(20, 100);
    expect(sent('player_projectile')).toHaveLength(1);
    expect(sent('attack_boss')).toHaveLength(0);
    expect(playHit).not.toHaveBeenCalled();
    land();
    expect(sent('attack_boss')).toHaveLength(1);
    expect(sent('player_projectile')).toHaveLength(1);
    expect(playHit).toHaveBeenCalledTimes(1);
    expect(sent('attack_player')).toHaveLength(0);
  });

  it('relays your place in the line and the share of the desktop boss rectangle', () => {
    seed();
    const { tap } = show(rect(0, 100, 200, 100));
    tap(50, 150);
    // Second in the lobby: x = 25, and 18 from the bottom is 82 from the top.
    expect(sent('player_projectile')[0]).toMatchObject({ startX: 25, startY: 82, targetX: 40, targetY: 50 });
  });

  it('still hits when the phone is turned during the flight', () => {
    seed();
    const { tap, turn } = show();
    tap(20, 250);
    turn(rect(0, 88, 375, 100));
    land();
    expect(sent('attack_boss')).toHaveLength(1);
  });

  it.each(['reveal', 'discussion'])('does nothing in %s', phase => {
    seed({ phase });
    const { tap } = show();
    tap(20, 100);
    expect(layers.own.projectiles).toHaveLength(0);
    expect(emit).not.toHaveBeenCalled();
  });

  it('lets a downed player shoot, as desktop does', () => {
    seed({ downed: true });
    const { tap } = show();
    tap(20, 100);
    land();
    expect(sent('player_projectile')).toHaveLength(1);
    expect(sent('attack_boss')).toHaveLength(1);
  });

  it('sends a spectator attack_boss once and never attack_player', () => {
    seed({ team: 'spectators' });
    const { tap } = show();
    tap(20, 100);
    expect(sent('attack_boss')).toHaveLength(0);
    land();
    expect(sent('attack_boss')).toHaveLength(1);
    expect(sent('attack_player')).toHaveLength(0);
  });
});

describe('PhoneCombat incoming shots', () => {
  const ring = (targetX: number, targetY: number) => ({
    projectiles: [{ id: 'r1', startX: 50, startY: 40, targetX, targetY, emoji: '💥' }],
  });

  it('flies the ring from the boss to your place and reports one hit on you', () => {
    seed();
    const { arena } = show();
    const hero = document.createElement('div');
    hero.getBoundingClientRect = () => rect(28, 270, 44, 64);
    arena.registerHero('p1', hero);

    act(() => socket.fire('boss_ring_attack', ring(25, 18)));
    expect(layers.boss.projectiles[0]).toMatchObject({ startX: 166.5, startY: 175.5, targetX: 50, targetY: 302 });
    land('boss');
    expect(sent('boss_damage_player')).toEqual([{ playerId: 'p1', damage: expect.any(Number) }]);
  });

  it('lets one ring hurt you once, and the next ring once more', () => {
    seed();
    const { arena } = show();
    const hero = document.createElement('div');
    hero.getBoundingClientRect = () => rect(28, 270, 44, 64);
    arena.registerHero('p1', hero);
    const six = (name: string) => ({
      projectiles: Array.from({ length: 6 }, (_, i) => ({ ...ring(25 + i, 18).projectiles[0], id: `${name}${i}` })),
    });

    for (const [name, total] of [['a', 1], ['b', 2]] as const) {
      act(() => socket.fire('boss_ring_attack', six(name)));
      for (const shot of layers.boss.projectiles) act(() => layers.boss.land(shot));
      expect(sent('boss_damage_player')).toHaveLength(total);
    }
  });

  it('reports nothing for a shot that lands far from you', () => {
    seed();
    show();
    act(() => socket.fire('boss_ring_attack', ring(95, 95)));
    land('boss');
    expect(sent('boss_damage_player')).toHaveLength(0);
  });

  it("draws another player's shot from the +N button to the same share of the box", () => {
    seed();
    const { arena } = show(rect(0, 100, 200, 100));
    const more = document.createElement('button');
    more.getBoundingClientRect = () => rect(300, 300, 44, 44);
    arena.registerOverflow(more);
    const shot = {
      playerId: 'p2', projectileId: 's1', startX: 5, startY: 5, targetX: 40, targetY: 50, emoji: '⚡',
    };

    act(() => socket.fire('player_projectile_fired', shot));
    expect(layers.other.projectiles[0]).toMatchObject({ startX: 322, startY: 322, targetX: 50, targetY: 150 });

    arena.registerOverflow(null);
    act(() => socket.fire('player_projectile_fired', { ...shot, projectileId: 's2' }));
    expect(layers.other.projectiles[1]).toMatchObject({ startX: 100, startY: 200 });
  });

  it('removes every listener and the tap handler on unmount', () => {
    seed();
    const { arena, unmount } = show();
    expect([...socket.listeners.keys()].sort()).toEqual(
      ['battle_emote', 'boss_ring_attack', 'player_projectile_fired'],
    );
    unmount();
    expect([...socket.listeners.values()].every(set => set.size === 0)).toBe(true);
    act(() => arena.onSpriteTap.current({ x: 20, y: 100 }));
    expect(emit).not.toHaveBeenCalled();
  });
});
