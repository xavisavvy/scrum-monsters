import { describe, it, expect, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { GameButton } from './GameButton';
import { useQuality } from '@/lib/settings/qualitySettings';

afterEach(() => {
  useQuality.getState().setAnimations('full');
  localStorage.clear();
});

describe('GameButton', () => {
  it('renders a plain button under Reduced animations', () => {
    useQuality.getState().setAnimations('reduced');
    render(<GameButton playSound={false}>Go</GameButton>);
    const btn = screen.getByRole('button', { name: 'Go' });
    expect(btn.getAttribute('style')).toBeNull();
  });

  it('is memoised', () => {
    expect((GameButton as unknown as { $$typeof: symbol }).$$typeof).toBe(Symbol.for('react.memo'));
  });

  it('still renders a button under Full', () => {
    useQuality.getState().setAnimations('full');
    render(<GameButton playSound={false}>Full</GameButton>);
    expect(screen.getByRole('button', { name: 'Full' })).toBeTruthy();
  });
});
