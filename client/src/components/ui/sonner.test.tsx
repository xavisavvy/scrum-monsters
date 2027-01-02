import { act, render, renderHook, screen } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { toast } from 'sonner';
import { Toaster } from './sonner';
import { usePhoneToastArea } from '@/lib/hooks/usePhoneToastArea';

const phone = vi.hoisted(() => ({ is: false }));
vi.mock('@/hooks/use-is-mobile', () => ({ useIsMobile: () => phone.is }));

async function showToast() {
  render(<Toaster />);
  act(() => {
    toast('Saved');
  });
  const item = await screen.findByText('Saved');
  return item.closest('[data-sonner-toaster]') as HTMLElement;
}

describe('Toaster', () => {
  afterEach(() => {
    act(() => {
      toast.dismiss();
    });
    phone.is = false;
  });

  it('sits top centre in the published area on a phone, marked as allowed over the boss', async () => {
    phone.is = true;
    const list = await showToast();
    expect(list.getAttribute('data-x-position')).toBe('center');
    expect(list.getAttribute('data-y-position')).toBe('top');
    expect(list.style.top).toContain('--phone-toast-top');
    expect(list.style.top).toContain('--phone-toast-clear');
    expect(list.style.left).toContain('--phone-toast-left');
    expect(list.style.width).toContain('--phone-toast-width');
    expect(list.closest('[data-over-boss]')).not.toBeNull();
  });

  it('stays top right on desktop with nothing added', async () => {
    const list = await showToast();
    expect(list.getAttribute('data-x-position')).toBe('right');
    expect(list.style.top).toBe('');
    expect(list.closest('[data-over-boss]')).toBeNull();
  });
});

describe('usePhoneToastArea', () => {
  const read = (name: string) => document.documentElement.style.getPropertyValue(name);

  it('publishes the element box, follows a resize and cleans up', () => {
    const element = document.createElement('div');
    let box = { top: 88, left: 0, width: 390 };
    element.getBoundingClientRect = () => box as DOMRect;
    const ref = { current: element };
    const { unmount } = renderHook(() => usePhoneToastArea(ref));
    expect([read('--phone-toast-top'), read('--phone-toast-left'), read('--phone-toast-width')]).toEqual([
      '88px',
      '0px',
      '390px',
    ]);
    box = { top: 88, left: 47, width: 375 };
    window.dispatchEvent(new Event('resize'));
    expect(read('--phone-toast-left')).toBe('47px');
    expect(read('--phone-toast-width')).toBe('375px');
    unmount();
    expect(read('--phone-toast-top')).toBe('');
    expect(read('--phone-toast-left')).toBe('');
    expect(read('--phone-toast-width')).toBe('');
  });
});
