import { act, render } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { PlayerCharacter } from './PlayerCharacter';

// The real SpriteRenderer: the hit effect once replaced its mirroring, so
// everyone walked left in battle while facing right.
const setHp = (hp: number) =>
  useGameState.setState({
    currentLobby: { gamePhase: 'battle', playerCombatStates: { p1: { hp, maxHp: 100 } } } as never,
  });

beforeEach(() => setHp(100));

it('walks left mirrored in battle, also while hit', () => {
  const { container } = render(
    <PlayerCharacter
      avatarClass="artificer" playerName="Tester" playerId="p1" position={{ x: 100, y: 100 }}
      onPositionChange={vi.fn()} onShoot={vi.fn()} isJumping={false} isDead={false}
      containerWidth={800} containerHeight={600} isMoving direction="left"
    />,
  );
  const sprite = () => container.querySelector<HTMLElement>('.sprite-renderer')!;
  expect(sprite().style.transform).toBe('scaleX(-1)');
  act(() => setHp(70));
  expect(container.querySelector('[data-damaged="true"]')).toBeTruthy();
  expect(sprite().style.transform).toBe('scaleX(-1)');
});
