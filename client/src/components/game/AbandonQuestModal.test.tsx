import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { AbandonQuestModal } from './AbandonQuestModal';

describe('AbandonQuestModal copy', () => {
  it('defaults to the quest wording (Battle unchanged)', () => {
    render(<AbandonQuestModal isOpen onClose={() => {}} onConfirm={() => {}} />);
    expect(screen.getByText('⚠️ Abandon Quest? ⚠️')).toBeTruthy();
    expect(screen.getByText('Are you sure you want to abandon this quest?')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Abandon Quest' })).toBeTruthy();
  });

  it('accepts title, body and confirm label overrides', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(
      <AbandonQuestModal
        isOpen
        onClose={onClose}
        onConfirm={onConfirm}
        title="End this session?"
        body="Progress on the remaining tickets is discarded."
        confirmLabel="End Session"
      />,
    );
    expect(screen.getByText(/End this session\?/)).toBeTruthy();
    expect(screen.getByText('Progress on the remaining tickets is discarded.')).toBeTruthy();
    expect(screen.queryByText(/abandon this quest/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'End Session' }));
    expect(onConfirm).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
