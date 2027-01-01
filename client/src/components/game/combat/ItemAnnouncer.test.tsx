import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useItemStore } from '@/lib/stores/useItemStore';
import { ItemAnnouncer } from './ItemAnnouncer';

beforeEach(() => {
  useItemStore.getState().resetInventory();
});

describe('ItemAnnouncer', () => {
  it('is a live region before there is anything to say, then says it', () => {
    render(<ItemAnnouncer />);
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');
    act(() => { useItemStore.setState({ announcement: 'You got a Bomb' }); });
    expect(screen.getByRole('status')).toBe(region);
    expect(region.textContent).toBe('You got a Bomb');
  });
});
