import { render, screen } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { ThrowTitleCard } from './ThrowTitleCard';

function renderWith(names: string[] | null, count = 9) {
  useGameState.setState({ throwTitle: names ? { names, count } : null });
  return render(<ThrowTitleCard />);
}

describe('ThrowTitleCard', () => {
  beforeEach(() => {
    useGameState.setState({ throwTitle: null });
  });

  it('renders nothing without a title', () => {
    const { container } = renderWith(null);
    expect(container.firstChild).toBeNull();
  });

  it.each([
    [['Sam'], 14, 'Sam', 'hit 14 times'],
    [['Sam'], 1, 'Sam', 'hit 1 time'],
    [['Sam', 'Ana'], 9, 'Sam and Ana', 'hit 9 times each'],
    [['Sam', 'Ana'], 1, 'Sam and Ana', 'hit 1 time each'],
    [['Sam', 'Ana', 'Bo', 'Kit'], 9, 'Sam, Ana, Bo and Kit', 'hit 9 times each'],
    [['A', 'B', 'C', 'D', 'E', 'F'], 9, 'A, B, C, D, E and F', 'hit 9 times each'],
    [['A', 'B', 'C', 'D', 'E', 'F', 'G'], 9, 'A, B, C, D, E and 2 others', 'hit 9 times each'],
    [['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], 9, 'A, B, C, D, E and 3 others', 'hit 9 times each'],
  ])('names %j hit %i', (names, count, nameLine, countLine) => {
    renderWith(names, count);
    expect(screen.getByRole('heading', { name: 'Tomato Magnet' })).toBeTruthy();
    expect(screen.getByText(nameLine)).toBeTruthy();
    expect(screen.getByText(countLine)).toBeTruthy();
  });

  it('keeps the order the server sent', () => {
    renderWith(['Zed', 'Amy']);
    expect(screen.getByText('Zed and Amy')).toBeTruthy();
  });

  it('lets a long name wrap and hides the splat from screen readers', () => {
    const { container } = renderWith(['<b>Averyveryverylongunbrokenname</b>']);
    const line = screen.getByText('<b>Averyveryverylongunbrokenname</b>');
    expect(line.className).toContain('[overflow-wrap:anywhere]');
    expect(container.querySelector('b')).toBeNull();
    const splat = container.querySelector('svg')!;
    expect(splat.getAttribute('width')).toBe('32');
    expect(splat.getAttribute('aria-hidden')).toBe('true');
  });
});
