import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useItemStore } from '@/lib/stores/useItemStore';
import { ItemAnnouncer } from './ItemAnnouncer';

const mobile = vi.hoisted(() => ({ value: true }));
vi.mock('@/hooks/use-is-mobile', () => ({ useIsMobile: () => mobile.value }));

beforeEach(() => {
  mobile.value = true;
  useItemStore.getState().resetInventory();
});

describe('ItemAnnouncer', () => {
  it('is a live region before there is anything to say, then says it', () => {
    render(<ItemAnnouncer />);
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');
    act(() => { useItemStore.setState({ announcement: 'You got a Bomb' }); });
    expect(region.textContent).toBe('You got a Bomb');
  });

  it('says nothing on a desktop, which has its own region', () => {
    mobile.value = false;
    const { container } = render(<ItemAnnouncer />);
    expect(container.innerHTML).toBe('');
  });
});
