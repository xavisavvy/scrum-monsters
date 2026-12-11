import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DevClassXPGrant } from './DevClassXPGrant';

const emit = vi.fn();
vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: () => ({ emit }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  emit.mockClear();
});

describe('DevClassXPGrant', () => {
  it('renders both buttons in DEV and emits the tier on click', () => {
    vi.stubEnv('DEV', true);
    render(<DevClassXPGrant />);
    fireEvent.click(screen.getByTestId('dev-grant-expert'));
    fireEvent.click(screen.getByTestId('dev-grant-master'));
    expect(emit).toHaveBeenNthCalledWith(1, 'dev_grant_class_xp', { tier: 'Expert' });
    expect(emit).toHaveBeenNthCalledWith(2, 'dev_grant_class_xp', { tier: 'Master' });
  });

  it('renders nothing when DEV is false', () => {
    vi.stubEnv('DEV', false);
    const { container } = render(<DevClassXPGrant />);
    expect(container).toBeEmptyDOMElement();
  });
});
