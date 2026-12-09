import React from 'react';
import { render, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { TeamCompetitionModal } from './TeamCompetitionModal';

vi.mock('./TeamScoreboard', () => ({ TeamScoreboard: () => <div>scoreboard</div> }));

const press = (key: string) =>
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true }));
  });

describe('TeamCompetitionModal', () => {
  it('closes on Escape even though focus stays on the game area', () => {
    const onClose = vi.fn();
    render(<TeamCompetitionModal isOpen onClose={onClose} />);

    press('Escape');

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('leaves Tab to the controls modal', () => {
    const onClose = vi.fn();
    render(<TeamCompetitionModal isOpen onClose={onClose} />);

    press('Tab');

    expect(onClose).not.toHaveBeenCalled();
  });

  it('does not listen for keys while closed', () => {
    const onClose = vi.fn();
    render(<TeamCompetitionModal isOpen={false} onClose={onClose} />);

    press('Escape');

    expect(onClose).not.toHaveBeenCalled();
  });
});
