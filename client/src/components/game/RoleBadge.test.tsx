import { render, screen } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { RoleBadge } from './RoleBadge';

beforeEach(() => {
  useGameState.setState({
    currentLobby: { id: 'l', hostId: 'h', coHostIds: ['c'], players: [] } as any,
  });
});

describe('RoleBadge', () => {
  it('shows * labelled Host for the host', () => {
    render(<RoleBadge playerId="h" />);
    const el = screen.getByLabelText('Host');
    expect(el.textContent).toBe('*');
    expect(el.getAttribute('title')).toBe('Host');
  });
  it('shows Co-host text badge for a co-host', () => {
    render(<RoleBadge playerId="c" />);
    expect(screen.getByLabelText('Co-host').textContent).toBe('Co-host');
  });

  it('shortens the co-host badge to + where space is tight', () => {
    render(<RoleBadge playerId="c" compact />);
    expect(screen.getByLabelText('Co-host').textContent).toBe('+');
  });
  it('renders nothing for others', () => {
    const { container } = render(<RoleBadge playerId="x" />);
    expect(container.innerHTML).toBe('');
  });
});
