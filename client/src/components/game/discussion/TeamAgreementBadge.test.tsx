import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { TeamAgreementBadge } from './TeamAgreementBadge';

describe('TeamAgreementBadge', () => {
  it('shows the agreed value', () => {
    render(<TeamAgreementBadge team="developers" agreement={{ status: 'agreed', value: 3, votedValues: [3] }} />);
    const el = screen.getByTestId('agreement-badge-developers');
    expect(el.textContent).toBe('Agreed: 3');
    expect(el.getAttribute('aria-label')).toBe('Developers: Agreed: 3');
  });
  it('shows Split', () => {
    render(<TeamAgreementBadge team="qa" agreement={{ status: 'split', votedValues: [5, 8] }} />);
    expect(screen.getByTestId('agreement-badge-qa').textContent).toBe('Split');
    expect(screen.getByLabelText('QA: Split')).toBeTruthy();
  });
  it('shows All unsure', () => {
    render(<TeamAgreementBadge team="qa" agreement={{ status: 'unsure', votedValues: [] }} />);
    expect(screen.getByTestId('agreement-badge-qa').textContent).toBe('All unsure');
  });
  it('shows No votes for skipped', () => {
    render(<TeamAgreementBadge team="qa" agreement={{ status: 'skipped', votedValues: [] }} />);
    expect(screen.getByTestId('agreement-badge-qa').textContent).toBe('No votes');
  });
  it('renders nothing for absent', () => {
    const { container } = render(<TeamAgreementBadge team="qa" agreement={{ status: 'absent', votedValues: [] }} />);
    expect(container.innerHTML).toBe('');
  });
});
